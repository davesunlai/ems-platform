"""EMSBOX agent — hlavní smyčky (brief §3, §5).

Spuštění:
    python -m emsbox.agent pair --server https://teraems.com --code A1B2C3D4
    python -m emsbox.agent run

Smyčky: config refresh (300 s, ETag) · poll zařízení (sdílené ems.adapters,
per-device poll_s) · sync (nejnovější napřed, max 1 batch/s, backoff 5 s→5 min
s jitterem) · heartbeat (60 s, per-device stav čtení). Vše přežije offline:
config cache na disku, telemetrie v SQLite bufferu.
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import os
import random
import time
from datetime import datetime, timezone
from pathlib import Path

from .buffer import Buffer
from . import clock as _clock
from .serverlink import ServerLink, load_credentials, save_credentials

logger = logging.getLogger("emsbox")
CONFIG_CACHE = os.environ.get("EMSBOX_CONFIG_CACHE", "/data/config.json")
try:
    from ems import __version__ as AGENT_VERSION   # box žije ve stejném repu jako platforma
except Exception:
    AGENT_VERSION = "0.0.0"


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _load_cached_config() -> dict | None:
    p = Path(CONFIG_CACHE)
    if p.exists():
        try:
            return json.loads(p.read_text())
        except Exception:
            return None
    return None


def _save_config(cfg: dict) -> None:
    p = Path(CONFIG_CACHE)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(cfg, ensure_ascii=False))


def _build_adapter(dev: dict):
    """Sdílené adaptéry ems.adapters přes stejnou factory jako serverový kolektor.
    transport modbus_tcp/http = beze změny; modbus_rtu přijde v další fázi."""
    from ems.collector.config import build_adapter
    from ems.core.model import Device, DeviceType
    # modbus_rtu: transport_params nesou serial_port/baudrate/... — adaptér při
    # serial_port automaticky použije ModbusSerialClient. Přístup na port serializuje
    # agentní _io_lock (jeden master na sběrnici; víc zařízení na jednom portu = další fáze).
    try:
        dtype = DeviceType(dev.get("device_type") or "generation")
    except ValueError:
        dtype = DeviceType.GENERATION
    d = Device(id=dev["device_uid"], name=dev.get("name") or dev["device_uid"],
               type=dtype, adapter=dev["adapter"], params=dict(dev.get("params") or {}))
    return build_adapter(d)


class Agent:
    def __init__(self, cred: dict):
        self.link = ServerLink(cred)
        self.buffer = Buffer(os.environ.get("EMSBOX_BUFFER", "/data/buffer.db"))
        self.cfg: dict = _load_cached_config() or {"devices": [], "settings": {}}
        self.adapters: dict[str, object] = {}
        self.dev_state: dict[str, dict] = {}     # uid -> {last_read_ts, ok, error}
        self._last_metrics_mono: dict[str, float] = {}
        self.started = time.monotonic()
        self.online = False
        self.last_sync_ts: str | None = None
        self._io_lock = asyncio.Lock()      # serializace čtení × povelů na sdíleném Modbus spojení
        self._server_drift: float | None = None   # s, box − server (z heartbeatu); None = neznámý
        self._server_drift_at: float = 0.0

    # --- config ------------------------------------------------------------
    async def refresh_config(self) -> None:
        try:
            cfg = await self.link.get_config()
        except Exception as exc:
            logger.warning("config pull selhal (jedu z cache): %s", exc)
            return
        if cfg is None:
            return                              # 304
        self.cfg = cfg
        _save_config(cfg)
        await self._reconcile()
        logger.info("config aktualizován: %s zařízení", len(cfg.get("devices", [])))

    async def _reconcile(self) -> None:
        want = {d["device_uid"]: d for d in self.cfg.get("devices", [])}
        for uid in list(self.adapters):
            if uid not in want:
                a = self.adapters.pop(uid)
                try:
                    await a.close()
                except Exception:
                    pass
        for uid, dev in want.items():
            if uid in self.adapters:
                continue
            try:
                a = _build_adapter(dev)
                await a.connect()
                self.adapters[uid] = a
                self.dev_state.pop(uid, None)
                logger.info("zařízení připojeno: %s (%s/%s)", dev.get("name"), dev["adapter"], dev.get("transport"))
            except Exception as exc:
                self.dev_state[uid] = {"last_read_ts": None, "ok": False, "error": str(exc)}
                logger.warning("připojení %s selhalo (retry za config tick): %s", uid, exc)

    # --- sběr --------------------------------------------------------------
    READ_TIMEOUT_S = 45.0      # tvrdý strop jednoho čtení (zaseklý soket po výpadku proudu)
    STALE_REINIT_S = 300.0     # bez vzorku tak dlouho → adaptér zahodit, _reconcile ho vytvoří znovu

    async def poll_once(self) -> None:
        cycle: list[tuple[str, str, dict]] = []
        now = time.monotonic()
        for uid, a in list(self.adapters.items()):
            try:
                async with self._io_lock:
                    reading = await asyncio.wait_for(a.read(), timeout=self.READ_TIMEOUT_S)
                metrics = {m.metric.value if hasattr(m.metric, "value") else str(m.metric): m.value
                           for m in (reading.measurements or [])}
                metrics.update(getattr(reading, "arrays", None) or {})     # pole (napětí článků BMS) — server je ukládá zvlášť
                if metrics:
                    ts = _now_iso()
                    cycle.append((uid, ts, metrics))
                    self.dev_state[uid] = {"last_read_ts": ts, "ok": True, "error": None}
                    self._last_metrics_mono[uid] = now
            except asyncio.TimeoutError:
                self.dev_state[uid] = {**self.dev_state.get(uid, {}), "ok": False, "error": f"timeout {self.READ_TIMEOUT_S:.0f} s"}
                logger.warning("čtení %s nedoběhlo do %.0f s — přeskočeno", uid, self.READ_TIMEOUT_S)
            except Exception as exc:
                self.dev_state[uid] = {**self.dev_state.get(uid, {}), "ok": False, "error": str(exc)}
            # tichý zásek (lekce 10. 11.: go-e po výpadku proudu 2 h bez vzorku a bez chyby) → adaptér znovu
            first = self._last_metrics_mono.setdefault(uid, now)
            if now - first > self.STALE_REINIT_S:
                logger.warning("zařízení %s bez vzorku %d min → adaptér vytvořím znovu", uid, int((now - first) // 60))
                try:
                    await a.close()
                except Exception:
                    pass
                self.adapters.pop(uid, None)
                self._last_metrics_mono.pop(uid, None)
        # v1.3.0: monotonic + boot_id + stav hodin → po NTP skoku se časy opraví při odeslání
        self.buffer.add_cycle(cycle, mono=time.monotonic(), boot=_clock.boot_id(), synced=_clock.synced())

    def _clock_bad(self) -> bool:
        """Hodiny nevěřit, když: server hlásí drift > 60 s, NEBO kernel hlásí nesynchronizováno a server
        drift zatím nepotvrdil jako malý (drift < 5 s do 10 min zpět hodiny rehabilituje — host bez NTP daemonu)."""
        fresh = (time.monotonic() - self._server_drift_at) < 600 and self._server_drift is not None
        if fresh and abs(self._server_drift) > 60:
            return True
        if _clock.synced() is False and not (fresh and abs(self._server_drift) < 5):
            return True
        return False

    # --- sync --------------------------------------------------------------
    async def sync_loop(self) -> None:
        backoff = 5.0
        warned_unsync = False
        while True:
            # Hodiny nesynchronizované (po výpadku proudu, před NTP) → nic neposílat; vzorky čekají
            # v bufferu a při odeslání se jim čas přepočítá z monotonic (viz clock.py).
            if self._clock_bad():
                if not warned_unsync:
                    logger.warning("hodiny nejsou synchronizované (NTP) — telemetrie čeká v bufferu")
                    warned_unsync = True
                await asyncio.sleep(10)
                continue
            if warned_unsync:
                logger.info("hodiny synchronizované — odesílám buffer (časy se přepočítají z monotonic)")
                warned_unsync = False
            batch = self.buffer.next_batch(int(self.cfg.get("settings", {}).get("max_batch_rows", 1000)))
            if not batch:
                await asyncio.sleep(2)
                continue
            # oprava časů + zahození vzorků pořízených před rebootem s nesynchronizovanými hodinami
            fixed = dropped = 0
            send = []
            for r in batch:
                ts, ok = _clock.corrected_ts(r["ts"], r.get("_mono"), r.get("_boot"))
                if ok:
                    r["ts"] = ts
                    fixed += 1
                elif r.get("_synced") == 0 and r.get("_boot") and r["_boot"] != _clock.boot_id():
                    dropped += 1          # čas neznámý a neopravitelný — raději nic než špatně
                    continue
                send.append(r)
            if fixed or dropped:
                logger.warning("sync: časy opraveny u %s vzorků, zahozeno %s (nesynchronizované hodiny před rebootem)",
                               fixed, dropped)
            if not send:
                self.buffer.ack([r["_id"] for r in batch])
                continue
            try:
                res = await self.link.send_telemetry(send, _now_iso())
                self.buffer.ack([r["_id"] for r in batch])
                backoff = 5.0
                self.last_sync_ts = _now_iso()
                self.online = True
                logger.info("sync: %s řádků (accepted %s, dup %s), buffer %s",
                            len(batch), res.get("accepted"), res.get("duplicates"),
                            self.buffer.stats()["rows"])
                await asyncio.sleep(1.0)         # max 1 batch/s
            except Exception as exc:
                self.online = False
                logger.warning("sync selhal (%s) — retry za %.0f s", exc, backoff)
                await asyncio.sleep(backoff + random.uniform(0, backoff / 3))
                backoff = min(backoff * 2, 300.0)

    # --- heartbeat ---------------------------------------------------------
    async def _handle_server_action(self, action: str | None) -> None:
        """Servisní akce doručené heartbeatem z teraems (doručení právě jednou)."""
        if not action:
            return
        logger.info("přijata servisní akce ze serveru: %s", action)
        if action == "reset_localui_password":
            try:
                p = "/data/localui_auth.json"
                if os.path.exists(p):
                    os.remove(p)
                logger.warning("SERVISNÍ AKCE: uživatelské heslo lokálního UI resetováno z teraems "
                               "— UI nabídne založení nového hesla")
                self._action_ack = {"action": action, "ok": True, "detail": "heslo smazáno, čeká na nové"}
            except Exception as exc:
                logger.error("reset hesla UI selhal: %s", exc)
                self._action_ack = {"action": action, "ok": False, "detail": str(exc)[:120]}
        elif action.startswith("open_console:"):
            sid = action.split(":", 1)[1]
            logger.warning("SERVISNÍ AKCE: otevírám konzoli (session %s…)", sid[:8])
            t = asyncio.create_task(self._console_session(sid))
            self._console_tasks = getattr(self, "_console_tasks", set())
            self._console_tasks.add(t)                      # držet referenci (GC lekce v0.72)
            t.add_done_callback(self._console_tasks.discard)
        elif action == "update_agent":
            try:
                with open("/data/update_request", "w") as f:
                    f.write(_now_iso())
                logger.warning("SERVISNÍ AKCE: vyžádán update agenta z teraems — hostový "
                               "emsbox-update.path spustí rebuild (kontejner se restartuje)")
            except Exception as exc:
                logger.error("zápis update_request selhal: %s", exc)
        else:
            logger.info("neznámá servisní akce ze serveru: %s", action)

    async def _console_session(self, sid: str) -> None:
        """PTY shell NA HOSTU (Raspberry) ⇄ WS na server. Přes nsenter do PID 1 hosta,
        takže technik má ps/dmesg/journalctl/systemctl/nmcli/df celého Pi. Vyžaduje docker run
        s --pid host a --cap-add SYS_ADMIN,SYS_PTRACE (+ /bin/nsenter je v image). Fallback:
        když nsenter/hostí PID nejsou dostupné, spustí se shell kontejneru (dřívější chování).
        Kontejner má --network host a nmcli
        přes D-Bus → řeší se odsud síť, DNS, /data. Idle konec po 15 min řeší server."""
        import fcntl
        import json as _json
        import os as _os
        import pty
        import shutil as _shutil
        import signal
        import struct
        import termios
        try:
            import websockets
        except Exception:
            logger.error("konzole: chybí balík websockets (rebuild image)")
            return
        url = self.link.server.replace("https://", "wss://").replace("http://", "ws://")
        url = f"{url}/api/ingest/v1/console/{sid}?token={self.link.token}"
        # shell na hostu přes nsenter (PID 1) — fallback do kontejneru, když to prostředí nedovolí
        host_ok = _os.path.exists("/proc/1/ns/mnt") and bool(_shutil.which("nsenter"))
        pid, fd = pty.fork()
        if pid == 0:   # dítě
            _os.environ["TERM"] = "xterm-256color"
            if host_ok:
                # -t 1: cíl PID 1 hosta; -m/-u/-i/-n/-p: mount/uts/ipc/net/pid namespace hosta.
                # `-i` (interaktivní), NE `-l` — login shell čte profil a když nikdo PTY hned
                # nečte, doběhne a pošle EOF (session padala za ~370 ms). (lekce 9. 9.)
                # v1.6.11: když nsenter selže (chybí --pid host / capability po restartu), spadni do shellu
                # kontejneru místo okamžitého konce session; chybová hláška zůstane v terminálu vidět.
                _os.execvp("/bin/sh", ["/bin/sh", "-c",
                    "nsenter -t 1 -m -u -i -n -p -- /bin/bash -i || nsenter -t 1 -m -u -i -n -p -- /bin/sh -i "
                    "|| { echo '[konzole] nsenter do hosta selhal — shell KONTEJNERU'; exec /bin/bash -i; }"])
            _os.execvp("/bin/bash", ["/bin/bash", "-i"])         # fallback: kontejner
            _os.execvp("/bin/sh", ["/bin/sh", "-i"])
            return
        logger.info("konzole: shell na %s (session %s…)", "HOSTU (nsenter)" if host_ok else "kontejneru", sid[:8])
        loop = asyncio.get_event_loop()
        stop = asyncio.Event()
        try:
            async with websockets.connect(url, max_size=2 ** 20, ping_interval=30, ping_timeout=30) as ws:
                async def pty_to_ws():
                    try:
                        while not stop.is_set():
                            data = await loop.run_in_executor(None, _os.read, fd, 4096)
                            if not data:
                                break
                            await ws.send(_json.dumps({"t": "o", "d": data.decode("utf-8", "replace")}))
                    finally:
                        stop.set()

                async def ws_to_pty():
                    try:
                        async for raw in ws:
                            try:
                                m = _json.loads(raw)
                            except Exception:
                                continue
                            if m.get("t") == "i":
                                _os.write(fd, m.get("d", "").encode())
                            elif m.get("t") == "r":
                                try:
                                    fcntl.ioctl(fd, termios.TIOCSWINSZ,
                                                struct.pack("HHHH", int(m.get("r", 24)), int(m.get("c", 80)), 0, 0))
                                except Exception:
                                    pass
                    finally:
                        stop.set()

                t1 = asyncio.create_task(pty_to_ws())
                t2 = asyncio.create_task(ws_to_pty())
                await asyncio.sleep(0.15)          # čtení PTY už běží → teď je bezpečné pobídnout prompt
                try:
                    _os.write(fd, b"\n")
                except OSError:
                    pass
                await stop.wait()
                for p in (t1, t2):
                    p.cancel()
                    try:
                        await p
                    except (asyncio.CancelledError, Exception):
                        pass
        except Exception as exc:
            logger.warning("konzole: session skončila: %s", exc)
        finally:
            try:
                _os.kill(pid, signal.SIGKILL)
                _os.close(fd)
            except Exception:
                pass
            logger.info("konzole: shell ukončen (session %s…)", sid[:8])

    async def heartbeat_loop(self) -> None:
        while True:
            st = self.buffer.stats()
            disk_free = None
            try:
                import shutil
                disk_free = int(shutil.disk_usage("/data").free / 1e6)
            except Exception:
                pass
            body = {"box_time": _now_iso(), "uptime_s": int(time.monotonic() - self.started),
                    "clock_synced": _clock.synced(),
                    "private_ip": _private_ip(), "fingerprint": _fingerprint(), **_sysinfo(),
                    "buffer_rows": st["rows"], "buffer_oldest_ts": st["oldest_ts"],
                    "disk_free_mb": disk_free, "agent_version": AGENT_VERSION, "serial_ports": _serial_ports(),
                    "devices": [{"device_uid": uid, **s} for uid, s in self.dev_state.items()]}
            try:
                ack = getattr(self, "_action_ack", None)
                if ack:
                    body["action_result"] = ack
                    self._action_ack = None
                resp = await self.link.heartbeat(body)
                self.online = True
                try:
                    st_ = (resp or {}).get("server_time")
                    if st_:
                        from datetime import datetime as _dt
                        srv = _dt.fromisoformat(st_.replace("Z", "+00:00")).timestamp()
                        self._server_drift = time.time() - srv
                        self._server_drift_at = time.monotonic()
                        if abs(self._server_drift) > 60:
                            logger.warning("hodiny boxu se liší od serveru o %.0f s", self._server_drift)
                except Exception:
                    pass
                await self._handle_server_action((resp or {}).get("action"))
            except Exception as exc:
                self.online = False
                logger.debug("heartbeat selhal: %s", exc)
            await asyncio.sleep(int(self.cfg.get("settings", {}).get("heartbeat_s", 60)))

    async def command_loop(self) -> None:
        """Povelový kanál (varianta B): povely planneru/ruční vykonává BOX —
        na střídači je jediný Modbus klient. Poll à 5 s, výsledek hned zpět."""
        from ems.control.dispatch import dispatch_command
        while True:
            await asyncio.sleep(5)
            try:
                cmds, cfg_etag = await self.link.get_commands()
            except Exception:
                continue
            # změna configu na serveru? (přiřazení/odebrání zařízení) → stáhni HNED, nečekej na 5min poll
            if cfg_etag and cfg_etag != getattr(self.link, "_config_etag", None):
                await self.refresh_config()
                await self._reconcile()
            for c in cmds:
                a = self.adapters.get(c["module_id"])
                if a is None:
                    try:
                        await self.link.send_command_result(c, False, {"error": "zařízení není na boxu připojeno"})
                    except Exception:
                        pass
                    continue
                try:
                    async with self._io_lock:
                        res = await dispatch_command(a, c["action"], c.get("params") or {})
                    ok, out = True, (res if isinstance(res, dict) else {"result": res})
                    logger.info("povel #%s '%s' (%s) OK", c["id"], c["action"], c["module_id"])
                except Exception as exc:
                    ok, out = False, {"error": str(exc)}
                    logger.warning("povel #%s '%s' selhal: %s", c["id"], c["action"], exc)
                try:
                    await self.link.send_command_result(c, ok, out)
                except Exception as exc:
                    logger.warning("odeslání výsledku povelu #%s selhalo: %s", c["id"], exc)

    async def config_loop(self) -> None:
        while True:
            await self.refresh_config()
            await self._reconcile()     # retry zařízení, kterým minule selhalo připojení (i při 304)
            await asyncio.sleep(int(self.cfg.get("settings", {}).get("config_poll_s", 300)))

    async def poll_loop(self) -> None:
        while True:
            t0 = time.monotonic()
            if any(d["device_uid"] not in self.adapters for d in self.cfg.get("devices", [])):
                await self._reconcile()          # zahozený (zaseklý) adaptér hned znovu
            await self.poll_once()
            # v1.10.7: rychlé okno — mezi plnými cykly čti zařízení s params.fast_window po 1 s (jen lehké bloky)
            while time.monotonic() - t0 < 29.0:
                t1 = time.monotonic()
                fast = self._fast_devices()
                if fast:
                    await self.poll_fast(fast)
                    # v1.15.4: surový záznam registrů do souboru — jen když okno obsahuje značku „raw“ (06:15-07:10,raw)
                    if time.monotonic() - self._last_raw >= self.RAW_DUMP_S:
                        for uid in fast:
                            if uid in self._raw_devices:
                                self._last_raw = time.monotonic()
                                await self.raw_dump(uid)
                # v1.11.1: živé sledování článků BMS — jen když je na serveru otevřené okno (settings.live)
                live = self._live_devices()
                if live and time.monotonic() - self._last_live >= float(self.cfg.get("settings", {}).get("live_s", 5)):
                    self._last_live = time.monotonic()
                    await self.poll_fast(live, method="read_live")
                # v1.14.2: zařízení s poll_s < 30 (síťová ochrana UF300 à 10 s) čti plným čtením i mezi cykly
                for d in self.cfg.get("devices", []):
                    uid, ps = d.get("device_uid"), float(d.get("poll_s") or 30)
                    if ps < 29 and uid in self.adapters and uid not in fast and time.monotonic() - max(t0, self._last_quick.get(uid, 0.0)) >= ps:
                        self._last_quick[uid] = time.monotonic()
                        await self.poll_fast([uid], method="read")
                # v1.10.10: hlídání provozního stavu měniče à STATE_WATCH_S (1 dotaz; server ukládá jen změnu)
                if time.monotonic() - self._last_state_watch >= self.STATE_WATCH_S:
                    self._last_state_watch = time.monotonic()
                    watch = [u for u, a in self.adapters.items() if hasattr(a, "read_state") and u not in fast]
                    if watch:
                        await self.poll_fast(watch, method="read_state")
                await asyncio.sleep(max(0.2, 1.0 - (time.monotonic() - t1)))
            await asyncio.sleep(max(0.2, 30.0 - (time.monotonic() - t0)))

    def _fast_devices(self) -> list[str]:
        """Zařízení, kterým právě běží rychlé okno: params.fast_window = "HH:MM-HH:MM[,HH:MM-HH:MM]" (čas Europe/Prague)."""
        out = []
        try:
            from zoneinfo import ZoneInfo
            now = datetime.now(ZoneInfo("Europe/Prague")).strftime("%H:%M")
        except Exception:        # image bez tzdata → SEČ (UTC+1); v létě by okno bylo o hodinu posunuté
            from datetime import timedelta
            now = (datetime.now(timezone.utc) + timedelta(hours=1)).strftime("%H:%M")
        self._raw_devices = set()
        for d in self.cfg.get("devices", []):
            uid = d.get("device_uid")
            a = self.adapters.get(uid)
            if a is None or not hasattr(a, "read_fast"):
                continue
            if "raw" in [x.strip().lower() for x in str((d.get("params") or {}).get("fast_window") or "").split(",")] and hasattr(a, "read_dump"):
                self._raw_devices.add(uid)
            for w in str((d.get("params") or {}).get("fast_window") or "").split(","):
                lo, _, hi = w.strip().partition("-")
                if len(lo) == 5 and len(hi) == 5 and (lo <= now < hi if lo <= hi else (now >= lo or now < hi)):
                    out.append(uid)
                    break
        return out

    RAW_DUMP_S = 1.0
    RAW_DIR = os.environ.get("EMSBOX_RAW_DIR", "/data")
    _last_raw = 0.0
    _raw_devices: set = set()

    async def raw_dump(self, uid: str) -> None:
        """Jeden řádek surových registrů do /data/raw_<zařízení>_<RRRRMMDD>.csv (středník, čas SEČ). Chyba nic neshodí."""
        try:
            a = self.adapters.get(uid)
            if a is None:
                return
            async with self._io_lock:
                regs = await asyncio.wait_for(a.read_dump(), timeout=90.0)   # dlouhý limit: nesmí se pustit zámek linky, dokud čtení ve vlákně běží
            if not regs:
                return
            try:
                from zoneinfo import ZoneInfo
                now = datetime.now(ZoneInfo("Europe/Prague"))
            except Exception:
                from datetime import timedelta
                now = datetime.now(timezone.utc) + timedelta(hours=1)
            path = os.path.join(self.RAW_DIR, f"raw_{uid}_{now:%Y%m%d}.csv")
            addrs = [s + i for s, c in a.DUMP_BLOCKS for i in range(c)]
            new = not os.path.exists(path)
            with open(path, "a", encoding="utf-8") as f:
                if new:
                    f.write("time;" + ";".join(str(x) for x in addrs) + "\n")
                f.write(now.strftime("%H:%M:%S.") + str(now.microsecond // 100000) + ";"
                        + ";".join(str(regs[x]) if x in regs else "" for x in addrs) + "\n")
        except Exception as exc:
            logger.info("surový záznam %s: %s", uid, exc)

    STATE_WATCH_S = 5.0
    _last_state_watch = 0.0
    _last_quick: dict = {}
    _last_live = 0.0

    def _live_devices(self) -> list[str]:
        out = []
        now = datetime.now(timezone.utc)
        for uid, until in (self.cfg.get("settings", {}).get("live") or {}).items():
            try:
                u = datetime.fromisoformat(str(until).replace("Z", "+00:00"))
            except ValueError:
                continue
            if u > now and hasattr(self.adapters.get(uid), "read_live"):
                out.append(uid)
        return out

    async def poll_fast(self, uids: list[str], method: str = "read_fast") -> None:
        cycle: list[tuple[str, str, dict]] = []
        for uid in uids:
            a = self.adapters.get(uid)
            if a is None:
                continue
            try:
                async with self._io_lock:
                    reading = await asyncio.wait_for(getattr(a, method)(), timeout=8.0)
                metrics = {m.metric.value if hasattr(m.metric, "value") else str(m.metric): m.value
                           for m in (reading.measurements or [])}
                metrics.update(getattr(reading, "arrays", None) or {})     # živé čtení BMS: pole napětí článků (v1.11.2 — chybělo)
                if metrics:
                    cycle.append((uid, _now_iso(), metrics))
            except Exception as exc:
                logger.info("rychlé čtení %s: %s", uid, exc)
        self.buffer.add_cycle(cycle, mono=time.monotonic(), boot=_clock.boot_id(), synced=_clock.synced())

    async def run(self) -> None:
        await self.refresh_config()
        await self._reconcile()
        await asyncio.gather(self.config_loop(), self.poll_loop(),
                             self.sync_loop(), self.heartbeat_loop(), self.command_loop())


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    ap = argparse.ArgumentParser(prog="emsbox.agent")
    sub = ap.add_subparsers(dest="cmd", required=True)
    p = sub.add_parser("pair", help="spárování se serverem (párovací kód z teraems.com)")
    p.add_argument("--server", default=os.environ.get("EMSBOX_SERVER", "https://teraems.com"))
    p.add_argument("--code", required=True)
    sub.add_parser("run", help="hlavní smyčka agenta")
    args = ap.parse_args()

    if args.cmd == "pair":
        import platform
        hw = {"machine": platform.machine(), "system": platform.system(), "node": platform.node()}
        res = asyncio.run(ServerLink.pair(args.server, args.code, hw))
        save_credentials(args.server, res["box_id"], res["box_token"])
        print(f"Spárováno: box_id={res['box_id']} (credentials uloženy)")
        return

    asyncio.run(run_with_ui())


async def ensure_factory_wifi() -> None:
    """Tovární záložní Wi-Fi profil: SSID 'emsbox' / heslo 'emsbox', nízká priorita (-10).
    Servisní záchrana: uživatel zapne hotspot 'emsbox' na mobilu → box se sám připojí →
    heartbeat donese IP na teraems fleet. Idempotentní; potřebuje NM přes host D-Bus."""
    import shutil as _sh
    import subprocess as _sp
    if not (_sh.which("nmcli") and os.path.exists("/run/dbus/system_bus_socket")):
        return
    try:
        # POZOR (lekce 9. 9.): `con show <name>` na některých NM/netplan systémech
        # nefunguje spolehlivě jako test existence → výpis všech jmen + přesná shoda.
        out = _sp.run(["nmcli", "-t", "-f", "UUID,NAME", "con", "show"],
                      capture_output=True, text=True, timeout=8).stdout
        mine = [ln.split(":")[0] for ln in out.splitlines() if ln.endswith(":emsbox-default")]
        for uid in mine[1:]:   # samo-úklid duplicit (na pilotu se jich namnožilo 10)
            _sp.run(["nmcli", "con", "delete", "uuid", uid], capture_output=True, text=True, timeout=8)
        if mine:
            return
        r = _sp.run(["nmcli", "con", "add", "type", "wifi", "ifname", "*",
                     "con-name", "emsbox-default", "ssid", "emsbox",
                     "wifi-sec.key-mgmt", "wpa-psk", "wifi-sec.psk", "emsbox123",
                     "connection.autoconnect", "yes", "connection.autoconnect-priority", "-10"],
                    capture_output=True, text=True, timeout=15)
        if r.returncode == 0:
            logger.info("Tovární Wi-Fi profil emsbox-default založen (SSID emsbox, priorita -10)")
        else:   # WPA-PSK chce 8+ znaků — proto heslo emsbox123, ne emsbox (lekce 7. 9.)
            logger.warning("Tovární Wi-Fi profil se nepodařilo založit: %s %s",
                           r.stdout.strip(), r.stderr.strip())
    except Exception as exc:
        logger.debug("ensure_factory_wifi: %s", exc)


async def wifi_watchdog() -> None:
    """Pojistka proti uvíznutí NM v need-auth po transientním selhání handshake při bootu
    (lekce 10. 9.): každých 60 s — je-li Wi-Fi profil s autoconnect, wlan0 nepřipojený a SSID
    v dosahu, znovu vtiskne uložené psk (vynuluje příznak „neplatné secrets") a zkusí con up.
    Max 1 pokus / 5 min na profil. Tovární emsbox-default se přeskakuje (má vlastní logiku)."""
    import shutil as _sh
    import subprocess as _sp
    if not (_sh.which("nmcli") and os.path.exists("/run/dbus/system_bus_socket")):
        return
    last: dict[str, float] = {}
    while True:
        await asyncio.sleep(60)
        try:
            act = _sp.run(["nmcli", "-t", "-f", "TYPE,DEVICE", "con", "show", "--active"],
                          capture_output=True, text=True, timeout=8).stdout
            if any(ln.startswith("802-11-wireless:") and ln.split(":")[1] for ln in act.splitlines()):
                continue   # Wi-Fi jede
            cons = _sp.run(["nmcli", "-t", "-f", "NAME,TYPE,AUTOCONNECT", "con", "show"],
                           capture_output=True, text=True, timeout=8).stdout
            cands = [ln.split(":")[0] for ln in cons.splitlines()
                     if ln.endswith(":802-11-wireless:yes") and ln.split(":")[0] != "emsbox-default"]
            if not cands:
                continue
            seen = _sp.run(["nmcli", "-t", "-f", "SSID", "dev", "wifi", "list"],
                           capture_output=True, text=True, timeout=15).stdout.splitlines()
            now = time.monotonic()
            for name in cands:
                ssid = _sp.run(["nmcli", "-g", "802-11-wireless.ssid", "con", "show", name],
                               capture_output=True, text=True, timeout=8).stdout.strip()
                if ssid not in seen or now - last.get(name, -1e9) < 300:
                    continue
                last[name] = now
                psk = _sp.run(["nmcli", "-s", "-g", "802-11-wireless-security.psk", "con", "show", name],
                              capture_output=True, text=True, timeout=8).stdout.strip()
                if psk:
                    _sp.run(["nmcli", "con", "mod", name, "802-11-wireless-security.psk", psk],
                            capture_output=True, text=True, timeout=8)
                r = _sp.run(["nmcli", "con", "up", name], capture_output=True, text=True, timeout=45)
                logger.warning("Wi-Fi watchdog: %s v dosahu, wlan0 odpojen → con up: %s",
                               name, "OK" if r.returncode == 0 else (r.stderr or r.stdout).strip()[-120:])
                if r.returncode == 0:
                    break
        except Exception as exc:
            logger.debug("wifi_watchdog: %s", exc)


async def run_with_ui() -> None:
    """Lokální web UI běží VŽDY (párovací wizard z mobilu); agent smyčky se
    spouštějí/zastavují podle přítomnosti credentials — vše bez restartu."""
    import uvicorn
    from emsbox.localui.app import create_app
    from .serverlink import ServerLink as SL

    await ensure_factory_wifi()
    _wd = asyncio.create_task(wifi_watchdog())   # reference držena (GC lekce)
    state: dict = {"cred": load_credentials(), "agent": None, "started": time.monotonic(), "_wd": _wd}
    tasks: dict = {"agent": None}

    async def start_agent() -> None:
        if tasks["agent"] is not None or not state["cred"]:
            return
        agent = Agent(state["cred"])
        state["agent"] = agent
        tasks["agent"] = asyncio.create_task(agent.run())
        logger.info("agent smyčky spuštěny (box_id=%s)", state["cred"]["box_id"])

    async def stop_agent() -> None:
        t = tasks.pop("agent", None)
        tasks["agent"] = None
        if t:
            t.cancel()
            try:
                await t
            except (asyncio.CancelledError, Exception):
                pass
        a = state.get("agent")
        if a:
            try:
                await a.link.close()
            except Exception:
                pass
        state["agent"] = None

    async def on_pair(server: str, code: str) -> dict:
        res = await SL.pair(server, code, _hw_info())
        save_credentials(server, res["box_id"], res["box_token"])
        state["cred"] = load_credentials()
        await start_agent()
        return {"ok": True, "box_id": res["box_id"]}

    async def on_unpair() -> dict:
        await stop_agent()
        Path(os.environ.get("EMSBOX_CRED", "/data/credentials.json")).unlink(missing_ok=True)
        state["cred"] = None
        return {"ok": True}

    async def announce_loop() -> None:
        """Nespárovaný box se hlásí serveru (přehled flotily na teraems) à 60 s."""
        import httpx
        server = os.environ.get("EMSBOX_SERVER", "https://teraems.com").rstrip("/")
        fp = _fingerprint()
        _warn = [-1e9]
        while True:
            if not state.get("cred") and not os.path.exists(
                    os.environ.get("EMSBOX_CRED", "/data/credentials.json")):
                try:
                    async with httpx.AsyncClient(timeout=15.0) as c:
                        r = await c.post(f"{server}/api/emsbox/announce",
                                         json={"fingerprint": fp, "private_ip": _private_ip(),
                                               "agent_version": AGENT_VERSION,
                                               "hw": {**_hw_info(), **_sysinfo()}})
                        r.raise_for_status()
                except Exception as exc:
                    if time.monotonic() - _warn[0] > 600:
                        _warn[0] = time.monotonic()
                        logger.warning("announce na %s selhal: %s", server, exc)
            await asyncio.sleep(60)

    state["on_pair"] = on_pair
    state["on_unpair"] = on_unpair
    app = create_app(state)
    await start_agent()
    state["_announce_task"] = asyncio.create_task(announce_loop())   # referenci DRŽET — bez ní task sebere GC
    port = int(os.environ.get("EMSBOX_HTTP_PORT", "80"))
    logger.info("lokální UI: http://<ip-boxu>%s", "" if port == 80 else f":{port}")
    server = uvicorn.Server(uvicorn.Config(app, host="0.0.0.0", port=port, log_level="warning"))
    await server.serve()


def _hw_info() -> dict:
    import platform
    return {"machine": platform.machine(), "system": platform.system(), "node": platform.node()}


def _parse_byid(listing: str) -> list[dict]:
    """Řádky `ls -l /dev/serial/by-id` → [{name, path, tty}] (name -> ../../ttyUSB1)."""
    out = []
    for line in listing.splitlines():
        if " -> " not in line:
            continue
        left, target = line.rsplit(" -> ", 1)
        name = left.split()[-1]
        out.append({"name": name, "path": f"/dev/serial/by-id/{name}", "tty": "/dev/" + target.strip().split("/")[-1]})
    return sorted(out, key=lambda x: x["name"])


def _serial_ports() -> list[dict]:
    """USB sériové převodníky na HOSTU (i ty vložené po startu kontejneru) + zda je agent vidí (`mapped`).
    Host se čte přes nsenter do PID 1 (stejně jako servisní konzole); bez něj jen to, co vidí kontejner."""
    import shutil
    import subprocess
    ports: list[dict] = []
    try:
        if os.path.exists("/proc/1/ns/mnt") and shutil.which("nsenter"):
            r = subprocess.run(["nsenter", "-t", "1", "-m", "--", "ls", "-l", "/dev/serial/by-id"],
                               capture_output=True, text=True, timeout=5)
            if r.returncode == 0:
                ports = _parse_byid(r.stdout)
    except Exception:
        ports = []
    if not ports:
        try:
            r = subprocess.run(["ls", "-l", "/dev/serial/by-id"], capture_output=True, text=True, timeout=5)
            ports = _parse_byid(r.stdout) if r.returncode == 0 else []
        except Exception:
            ports = []
    for i, p in enumerate(ports):
        p["mapped"] = os.path.exists(p["path"]) or (i == 0 and os.path.exists("/dev/ttyUSB0"))
        p["legacy_alias"] = "/dev/ttyUSB0" if i == 0 else None      # první převodník je v kontejneru i jako /dev/ttyUSB0
    return ports


def _sysinfo() -> dict:
    """Hostname, Wi-Fi SSID (bez hesla!), disk a RAM. Hostname/SSID čteme z hostu
    přes ro mount /etc → /host/etc (viz docker run -v /etc:/host/etc:ro)."""
    import glob
    import re
    import shutil
    out: dict = {}
    for p in ("/host/etc/hostname", "/etc/hostname"):
        try:
            out["hostname"] = open(p).read().strip()
            break
        except Exception:
            pass
    # aktivní wifi? (wireless adresář + operstate up)
    wifi_up = False
    for iface in glob.glob("/sys/class/net/*"):
        if os.path.isdir(iface + "/wireless"):
            try:
                wifi_up = wifi_up or open(iface + "/operstate").read().strip() == "up"
            except Exception:
                pass
    ssid = None
    if wifi_up:
        import subprocess
        for iface in glob.glob("/sys/class/net/*"):
            if not os.path.isdir(iface + "/wireless"):
                continue
            name = os.path.basename(iface)
            try:  # PRIMÁRNĚ ovladač (iw) — říká, k čemu je wifi REÁLNĚ připojená
                iw_out = subprocess.run(["iw", "dev", name, "link"], capture_output=True,
                                        text=True, timeout=5).stdout
                m = re.search(r"^\s*SSID:\s*(.+)$", iw_out, re.M)
                if m:
                    ssid = m.group(1).strip()
                    break
            except Exception:
                pass
        if not ssid:  # fallback: config soubory (wpa_supplicant vč. per-interface, NetworkManager)
            for f in (glob.glob("/host/etc/wpa_supplicant/wpa_supplicant*.conf")
                      + glob.glob("/host/etc/NetworkManager/system-connections/*")):
                try:
                    m = re.search(r'ssid="([^"]+)"', open(f).read()) or re.search(r"^ssid=(.+)$", open(f).read(), re.M)
                    if m:
                        ssid = m.group(1).strip().strip('"')
                        break
                except Exception:
                    pass
    out["wifi_ssid"] = ssid                      # None = LAN/eth
    # Heslo připojené Wi-Fi do heartbeatu (rozhodnutí 7. 9.: fleet ho ukáže adminovi —
    # servisní scénář „jaké heslo jsme u klienta nastavili"). Čte se z NetworkManageru.
    out["wifi_psk"] = None
    if ssid:
        import subprocess as _sp
        try:
            cons = _sp.run(["nmcli", "-t", "-f", "NAME,TYPE", "con", "show", "--active"],
                           capture_output=True, text=True, timeout=8).stdout
            for line in cons.splitlines():
                name, _, typ = line.partition(":")
                if "wireless" in typ:
                    psk = _sp.run(["nmcli", "-s", "-g", "802-11-wireless-security.psk",
                                   "con", "show", name], capture_output=True, text=True, timeout=8).stdout.strip()
                    out["wifi_psk"] = psk or None
                    break
        except Exception:
            pass
    try:
        du = shutil.disk_usage("/data" if os.path.isdir("/data") else "/")   # volume leží na disku hostu
        out["disk_total_mb"] = int(du.total / 1e6)
        out["disk_free_mb"] = int(du.free / 1e6)
    except Exception:
        pass
    try:
        mi = {}
        for ln in open("/proc/meminfo"):
            k, v = ln.split(":", 1)
            mi[k] = int(v.strip().split()[0])
        out["mem_total_mb"] = mi["MemTotal"] // 1024
        out["mem_used_mb"] = (mi["MemTotal"] - mi.get("MemAvailable", mi["MemTotal"])) // 1024
    except Exception:
        pass
    return out


def _private_ip() -> str | None:
    import socket
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return None


def _fingerprint() -> str:
    try:
        with open("/etc/machine-id") as f:
            return "mid-" + f.read().strip()
    except Exception:
        import uuid
        return "mac-" + hex(uuid.getnode())


if __name__ == "__main__":
    main()
