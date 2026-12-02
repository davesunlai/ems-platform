"""Kolektor: čte registr modulů z DB a periodicky pollovuje.

Spuštění:
    EMS_SINK=timescale python -m ems.collector.main

Reconciling smyčka: v každém cyklu načte aktivní čtecí moduly z DB a srovná
je s běžícími adaptéry — nové připojí, odebrané/vypnuté zavře. Díky tomu se
změny v admin UI (přidání/zapnutí/vypnutí modulu) projeví bez restartu.

Odolnost: chyba jednoho modulu (čtení i připojení) nezhodí celek; chyba DB
při načítání registru ponechá běžící adaptéry beze změny.
"""
from __future__ import annotations

import asyncio
import time
import logging
import os
import signal

from ems.core.model import Device, reading_to_samples
from ems.modules import db as modules_db
from ems.market import db as market_db
from ems.market.spot import fetch_current_price_czk, fetch_day_slots
from ems.automation import db as automation_db
from ems.automation.engine import evaluate_all
from ems.control import db as control_db
from ems.api.db import list_devices
from ems.forecast import db as forecast_db
from ems.forecast import service as forecast_service
from ems.pricing import db as pricing_db
from ems.pricing import fx as pricing_fx
from ems.planner import db as planner_db
from ems.planner import service as planner_service
from ems.notify import dispatch as notify_dispatch
from ems.outputs.engine import evaluate_outputs
from ems.outages.service import refresh_all as refresh_outages_all
from .config import build_adapter, build_sink

logging.basicConfig(
    level=os.getenv("EMS_LOG_LEVEL", "INFO"),
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)
logger = logging.getLogger("ems.collector")

POLL_INTERVAL = float(os.getenv("EMS_POLL_INTERVAL", "10"))
# Po ručním povelu (Stop / Nabíjet / Vybíjet) nech plánovač modul takto dlouho na pokoji:
MANUAL_OVERRIDE_SEC = float(os.getenv("EMS_MANUAL_OVERRIDE_SEC", "1800"))
MANUAL_TARGET_MAX_SEC = float(os.getenv("EMS_MANUAL_TARGET_MAX_SEC", str(12 * 3600)))   # ruční povel S CÍLEM SoC drží do cíle, nejdéle 12 h
DEVICES_PATH = os.getenv("EMS_DEVICES", "devices.yaml")
MARKET_REFRESH = float(os.getenv("EMS_MARKET_REFRESH", "300"))  # s


def _module_to_device(m) -> Device:
    return Device(id=m.id, type=m.device_type, adapter=m.adapter, name=m.name,
                  region=m.region, params=m.params)


def _module_sig(m) -> str:
    """Podpis modulu pro detekci změny (adaptér + parametry, např. host/port)."""
    import json
    return json.dumps({"adapter": m.adapter, "params": m.params}, sort_keys=True, default=str)


READ_TIMEOUT_S = float(os.getenv("EMS_READ_TIMEOUT_S", "45"))     # tvrdý strop jednoho čtení (zaseklý soket po výpadku)
STALE_REINIT_S = float(os.getenv("EMS_STALE_REINIT_S", "300"))    # bez vzorku tak dlouho → adaptér znovu vytvořit


async def poll_device(adapter, sink, params: dict | None = None, entry: dict | None = None) -> None:
    try:
        reading = await asyncio.wait_for(adapter.read(), timeout=READ_TIMEOUT_S)
        if entry is not None and reading.measurements:
            entry["last_ok"] = time.monotonic()
        samples = reading_to_samples(reading)
        if params is not None:          # 🔬 diagnostické veličiny jen v aktivním okně
            from ems.core.diag import keep_metric
            samples = [s for s in samples if keep_metric(str(getattr(s.metric, "value", s.metric)), params,
                                                         reading.device_id, s.time, getattr(s, "value", None))]
        await sink.write(samples)
        if reading.states and hasattr(sink, "write_states"):
            await sink.write_states(reading.device_id, reading.states)
        # heat_pump: plný snapshot do hp_telemetry (podklad karty, běhů a denních agregací)
        snap = getattr(adapter, "_last", None)
        if snap is not None and adapter.__class__.__name__ == "StiebelIsgAdapter" and reading.measurements:
            try:
                from ems.heatpump import db as hp_db
                from ems.heatpump import service as hp_service
                await hp_db.insert(reading.device_id, snap)
                await hp_service.on_snapshot(reading.device_id, snap)
            except Exception as exc:
                logger.debug("hp_telemetry insert: %s", exc)
        # ev_charger: snapshot do ev_telemetry + edge detektor relací (vzor TČ)
        if snap is not None and adapter.__class__.__name__ == "GoeChargerAdapter" and reading.measurements:
            try:
                from ems.evcharger import db as ev_db
                from ems.evcharger import service as ev_service
                await ev_db.insert(reading.device_id, snap)
                await ev_service.on_snapshot(reading.device_id, snap, (entry or {}).get("locality_id"))
            except Exception as exc:
                logger.debug("ev_telemetry insert: %s", exc)
    except asyncio.TimeoutError:
        logger.warning("Čtení '%s' nedoběhlo do %.0f s — přeskočeno", getattr(adapter, "device_id", "?"), READ_TIMEOUT_S)
        if entry is not None:
            entry["last_error"] = f"timeout {READ_TIMEOUT_S:.0f} s"
            entry.setdefault("last_ok", time.monotonic() - 1)
    except Exception as exc:
        logger.warning("Čtení '%s' selhalo: %s", getattr(adapter, "device_id", "?"), exc)
        if entry is not None:
            entry["last_error"] = str(exc)
            entry.setdefault("last_ok", time.monotonic() - 1)


async def reinit_stale(active: dict) -> None:
    """Zařízení bez platného vzorku > STALE_REINIT_S (i bez chyby — tichý zásek po výpadku proudu, lekce 10. 11.:
    go-e na boxu mlčel 2 h) → adaptér zavřít a odebrat; reconcile ho v dalším cyklu vytvoří znovu."""
    now = time.monotonic()
    for mid, e in list(active.items()):
        if e.get("control_only"):
            continue
        ad = e.get("adapter")
        last_ok = getattr(ad, "last_ok", None) or e.get("last_ok")
        if last_ok is None:
            continue
        if now - last_ok > STALE_REINIT_S and now - e.get("_reinit_at", 0) > STALE_REINIT_S:
            logger.warning("Modul %s bez vzorku %d min → adaptér znovu vytvořím", mid, int((now - last_ok) // 60))
            try:
                await ad.close()
            except Exception:
                pass
            del active[mid]


DEVICE_OFFLINE_MIN = 15


async def _isg_probe(host: str) -> str:
    """Rozliší, PROČ ISG neodpovídá: web běží + hlásí CAN / web běží, 502 odmítá / nedostupné."""
    import httpx
    html = ""
    try:
        async with httpx.AsyncClient(timeout=5.0) as c:
            r = await c.get(f"http://{host}/")
            html = r.text if r.status_code == 200 else ""
    except Exception:
        return ("ISG není dostupné po síti (ping/kabel/napájení gateway). Po obnovení napájení často pomůže "
                "restart ISG (vytáhnout na 10 s).")
    low = html.lower()
    if "can" in low and any(k in low for k in ("není připojen", "nicht angeschlossen", "not connected", "chyba spojení",
                                                "verbindungsfehler", "connection error")):
        return ("ISG hlásí „Není připojen kabel CAN / chyba spojení“ — gateway ztratila sběrnici k regulátoru TČ (WPM), "
                "Modbus proto neběží. Postup: 1) restart ISG (napájení na 10 s), 2) kabel CAN na X1.18/X1.19, "
                "3) restart regulátoru WPM, pak znovu ISG. (27. 10. 2026 stačil restart ISG.)")
    return ("ISG web běží, ale Modbus TCP (port 502) odmítá spojení — zkontrolovat nastavení Modbus v ISG "
            "(Profil → Nastavení → Modbus) nebo restartovat ISG.")


async def tick_device_watchdog(state: dict, active: dict) -> None:
    """Výstraha + e-mail, když zařízení neodpovídá > DEVICE_OFFLINE_MIN (typicky po výpadku proudu),
    s diagnózou pro Stiebel ISG; při návratu zaloguje „opět online“. v1.4.0."""
    now = time.monotonic()
    if now - state.get("_devwd_ts", 0) < 60:
        return
    state["_devwd_ts"] = now
    down = state.setdefault("_dev_down", {})
    for mid, e in list(active.items()):
        if e.get("control_only"):
            continue
        ad = e.get("adapter")
        last_ok = getattr(ad, "last_ok", None) or e.get("last_ok")
        err = getattr(ad, "last_error", None) or e.get("last_error")
        if last_ok is None:
            continue
        silent_s = now - last_ok
        lid = e.get("locality_id")
        try:
            from ems.alerts import db as alerts_db
            from ems.notify import dispatch as notify_dispatch
            if silent_s > DEVICE_OFFLINE_MIN * 60 and err and mid not in down:
                down[mid] = now
                name = e.get("name") or mid
                if ad.__class__.__name__ == "StiebelIsgAdapter":
                    why = await _isg_probe(getattr(ad, "host", ""))
                    title = f"🌀 TČ neodpovídá – {name}"
                else:
                    why = f"Poslední chyba: {err}"
                    title = f"📵 Zařízení neodpovídá – {name}"
                await alerts_db.record_event(lid, "device", title,
                                             f"Bez platného čtení {int(silent_s // 60)} min. {why}")
                await notify_dispatch.notify_new_alerts()
                logger.warning("watchdog: %s neodpovídá %d min", mid, silent_s // 60)
            elif silent_s < 120 and mid in down:
                mins = int((now - down.pop(mid)) // 60) + DEVICE_OFFLINE_MIN
                await alerts_db.record_event(lid, "device", f"✅ Zařízení opět online – {e.get('name') or mid}",
                                             f"Výpadek čtení ≈ {mins} min.")
        except Exception as exc:
            logger.debug("watchdog %s: %s", mid, exc)


async def tick_island(state: dict) -> None:
    """Ostrovní režim Solisu: síťová napětí ~0 a backup výstup pod napětím → událost (1× na epizodu). v1.4.0."""
    now = time.monotonic()
    if now - state.get("_island_ts", 0) < 60:
        return
    state["_island_ts"] = now
    try:
        from ems.api.db import get_pool
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT device_id, m.locality_id,
                          max(value) FILTER (WHERE metric IN ('grid_voltage_l1','grid_voltage_l2','grid_voltage_l3')) AS grid_v,
                          max(value) FILTER (WHERE metric IN ('backup_voltage_l1','backup_voltage_l2','backup_voltage_l3')) AS backup_v,
                          max(value) FILTER (WHERE metric = 'backup_load_power') AS backup_w
                   FROM samples s JOIN modules m ON m.id = s.device_id
                   WHERE s.time > now() - interval '3 minutes' AND m.adapter = 'solis'
                     AND metric IN ('grid_voltage_l1','grid_voltage_l2','grid_voltage_l3',
                                    'backup_voltage_l1','backup_voltage_l2','backup_voltage_l3','backup_load_power')
                   GROUP BY device_id, m.locality_id""")
        isl = state.setdefault("_island", {})
        from ems.alerts import db as alerts_db
        from ems.notify import dispatch as notify_dispatch
        for r in rows:
            gv, bv = r["grid_v"], r["backup_v"]
            if gv is None or bv is None:
                continue
            island = gv < 50 and bv > 180
            dev = r["device_id"]
            if island and dev not in isl:
                isl[dev] = now
                await alerts_db.record_event(r["locality_id"], "island", f"🏝 Ostrovní režim – {dev}",
                                             f"Síť bez napětí (max {gv:.0f} V), zálohovaný výstup drží {bv:.0f} V, "
                                             f"zátěž na záloze {(r['backup_w'] or 0):.0f} W.")
                await notify_dispatch.notify_new_alerts()
            elif not island and dev in isl:
                mins = int((now - isl.pop(dev)) // 60)
                await alerts_db.record_event(r["locality_id"], "island", f"🔌 Síť obnovena – {dev}",
                                             f"Ostrovní režim trval ≈ {mins} min.")
    except Exception as exc:
        logger.debug("tick_island: %s", exc)


from ems.control.dispatch import dispatch_command  # sdílené s EMSBOX agentem


async def process_queue(active: dict) -> None:
    """Vyřídí čekající povely pro aktivní moduly — SEKVENČNĚ v rámci cyklu,
    takže nekoliduje se čtením (jediné spojení na měnič)."""
    ids = list(active)
    if not ids:
        return
    try:
        cmds = await control_db.fetch_pending(ids)
    except Exception as exc:
        logger.debug("Načtení fronty povelů selhalo: %s", exc)
        return
    try:
        from ems.battest import db as battest_db, engine as battest_engine
        locked = await battest_db.running_modules()
    except Exception:
        locked, battest_engine = set(), None
    for c in cmds:
        adapter = (active.get(c["module_id"]) or {}).get("adapter")
        if adapter is None:
            continue
        # 🧪 test baterie: do fronty modulu smí jen test, keepalive, strop exportu a samoléčba
        if c["module_id"] in locked and battest_engine is not None:
            src = (c["params"] or {}).get("source") or c.get("username") or "manual"
            if src not in battest_engine.ALLOWED_SOURCES and c["action"] not in ("force_poke", "read_controls", "read_holding", "read_input"):
                await control_db.complete(c["id"], False, {"error": "běží test baterie — povel odmítnut", "source": src})
                logger.info("battest: povel #%s %s od %s odmítnut (zámek)", c["id"], c["action"], src)
                continue
        # Zatoulaný keepalive „poke" (z doby před Stopem) nesmí znovu nahodit force.
        if c["action"] == "force_poke":
            try:
                stt = (await control_db.get_states([c["module_id"]])).get(c["module_id"]) or {}
                if stt.get("action") not in ("force_charge", "force_discharge"):
                    await control_db.complete(c["id"], True, {"skipped": "modul neforcuje"})
                    continue
            except Exception:
                pass
        try:
            res = await dispatch_command(adapter, c["action"], c["params"] or {})
            await control_db.complete(c["id"], True, res if isinstance(res, dict) else {"result": res})
            # aktuální stav zapisuj jen pro provozní režimy (ne limity/čtení)
            if c["action"] in ("ev_set", "ev_release"):      # wallbox: stav = aktuální cíl EMS
                try:
                    tgt = getattr(adapter, "target", None)
                    await control_db.set_state(c["module_id"], "ev_set" if tgt else "idle",
                                               {**(c["params"] or {}), "target": tgt or {}},
                                               source=(c["params"] or {}).get("source", "manual"),
                                               username=c.get("username"))
                except Exception:
                    pass
            if c["action"] in ("force_charge", "force_discharge", "stop", "spiral"):
                try:
                    act = "idle" if c["action"] == "stop" else c["action"]
                    await control_db.set_state(c["module_id"], act, c["params"] or {},
                                               source=(c["params"] or {}).get("source", "manual"),
                                               username=c.get("username"))
                except Exception:
                    pass
                # notifikace operace (spuštění režimu i návrat do Self-Use)
                # ⚖ balancování střídá nabíjení/čekání/vybíjení po minutách → jeho kroky se neoznamují (v1.12.2)
                if c["action"] in ("force_charge", "force_discharge", "spiral", "stop") \
                        and (c["params"] or {}).get("source") != "bms_balance":
                    try:
                        from ems.alerts import db as alerts_db
                        loc_id = next((d.get("locality_id") for d in await list_devices()
                                       if d["device_id"] == c["module_id"]), None)
                        p = c["params"] or {}
                        pw = p.get("power")
                        label = {"force_charge": "Vynucené nabíjení", "force_discharge": "Vybíjení do sítě",
                                 "spiral": "Spirála", "stop": "Návrat do Self-Use (stop)"}[c["action"]]
                        src = p.get("source") or "manual"
                        parts = []
                        if c["action"] == "stop":
                            parts.append("řízení zastaveno")
                        elif pw is not None:
                            parts.append(f"{pw/100:.1f} kW")
                        parts.append("ručně" if src == "manual" else src)
                        if p.get("reason"):
                            parts.append(p["reason"])     # důvod (spot/plánovač/spirála) – ať je vidět co se děje
                        detail = " · ".join(parts)
                        kind = "stop" if c["action"] == "stop" else c["action"]
                        await alerts_db.record_event(loc_id, kind, f"{label} – {c['module_id']}", detail)
                        await notify_dispatch.notify_new_alerts()  # rozešli hned, nečekej na tick
                    except Exception:
                        pass
            logger.info("Povel #%s '%s' (%s) OK: %s", c["id"], c["action"], c["module_id"], res)
        except Exception as exc:
            await control_db.complete(c["id"], False, {"error": str(exc)})
            logger.warning("Povel #%s '%s' (%s) selhal: %s", c["id"], c["action"], c["module_id"], exc)


async def _connect_module(m):
    adapter = build_adapter(_module_to_device(m))
    await adapter.connect()
    return adapter


async def reconcile(active: dict, sink) -> None:
    """Srovná běžící adaptéry s aktivními moduly v DB.

    active: {mid: {"adapter": <adaptér>, "sig": <podpis>}}
    Nové připojí, odebrané/vypnuté zavře a u existujících detekuje změnu
    parametrů (host/port/adaptér) -> zavře staré spojení a připojí znovu,
    takže změna IP v UI se projeví do jednoho cyklu (~POLL_INTERVAL).
    """
    try:
        wanted = await modules_db.list_enabled_reads()
    except Exception as exc:
        logger.warning("Načtení registru modulů selhalo, ponechávám stávající: %s", exc)
        return
    # Moduly za EMSBOXem franta NEPŘIPOJUJE vůbec: čtení i POVELY vykonává box
    # (povelový kanál /api/ingest/v1/commands) — na střídači je tak jediný klient.
    control_only_ids = set()   # ponecháno kvůli logům/sig, vždy prázdné
    wanted_by_id = {m.id: m for m in wanted if not getattr(m, "emsbox_id", None)}

    # připoj nové + reconnectuj změněné
    for mid, m in wanted_by_id.items():
        sig = _module_sig(m) + ("|box" if m.id in control_only_ids else "")
        cur = active.get(mid)
        if cur is None:
            try:
                active[mid] = {"adapter": await _connect_module(m), "sig": sig,
                               "control_only": mid in control_only_ids, "params": dict(m.params or {}),
                               "locality_id": getattr(m, "locality_id", None), "name": getattr(m, "name", mid),
                               "last_ok": time.monotonic(), "_reinit_at": time.monotonic()}
                logger.info("Modul připojen: %s (adaptér=%s%s)", mid, m.adapter,
                            ", jen povely — čte EMSBOX" if mid in control_only_ids else "")
            except Exception as exc:
                logger.warning("Připojení modulu '%s' selhalo (zkusím příště): %s", mid, exc)
        elif cur["sig"] != sig:
            # parametry/adaptér se změnily -> zavři staré a připoj znovu
            try:
                await cur["adapter"].close()
            except Exception:
                pass
            try:
                active[mid] = {"adapter": await _connect_module(m), "sig": sig,
                               "control_only": mid in control_only_ids, "params": dict(m.params or {}),
                               "locality_id": getattr(m, "locality_id", None), "name": getattr(m, "name", mid)}
                logger.info("Modul přenastaven za běhu: %s%s", mid,
                            " (jen povely — čte EMSBOX)" if mid in control_only_ids else " (nové parametry)")
            except Exception as exc:
                del active[mid]  # spadlo -> příští cyklus zkusí jako nový
                logger.warning("Reconnect modulu '%s' selhal (zkusím příště): %s", mid, exc)

    # odpoj odebrané/vypnuté
    for mid in list(active):
        if mid not in wanted_by_id:
            try:
                await active[mid]["adapter"].close()
            except Exception:
                pass
            del active[mid]
            logger.info("Modul odpojen: %s", mid)


async def run() -> None:
    # příprava registru + jednorázová migrace z devices.yaml
    try:
        await modules_db.ensure_schema()
        await modules_db.seed_from_devices(DEVICES_PATH)
        await market_db.ensure_schema()
        await market_db.ensure_history_schema()
        await automation_db.ensure_schema()
        await control_db.ensure_queue_schema()
        await control_db.ensure_state_schema()
        await control_db.ensure_spot_rule_schema()
        await forecast_db.ensure_schema()
        await pricing_db.ensure_schema()
        await planner_db.ensure_schema()
        from ems.heatpump import db as hp_db
        await hp_db.ensure_schema()
        from ems.evcharger import db as ev_db
        await ev_db.ensure_schema()
        from ems.cars import db as cars_db
        await cars_db.ensure_schema()
        from ems.emsbox import db as eb_db
        await eb_db.ensure_schema()
        from ems.battest import db as battest_db
        await battest_db.ensure_schema()
        from ems.alerts import db as alerts_db
        await alerts_db.ensure_schema()
        from ems.cells import db as cells_db
        await cells_db.ensure_schema()
    except Exception as exc:
        logger.error("Inicializace registru modulů selhala: %s", exc)

    sink = build_sink()
    active: dict = {}
    state = {"last_market": 0.0}

    stop = asyncio.Event()

    def _handle_signal() -> None:
        logger.info("Ukončuji…")
        stop.set()

    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        try:
            loop.add_signal_handler(sig, _handle_signal)
        except NotImplementedError:
            pass

    logger.info("Kolektor běží (registr z DB), interval=%ss", POLL_INTERVAL)
    try:
        while not stop.is_set():
            await reconcile(active, sink)
            if active:
                await asyncio.gather(*(poll_device(e["adapter"], sink, e.get("params"), e)
                                       for e in active.values() if not e.get("control_only")))
                await reinit_stale(active)
                await process_queue(active)
            await tick_market_and_automation(state)
            try:
                from ems.cars import service as cars_service
                await cars_service.tick(state)          # 🚘 BMW CarData: device flow, tokeny, stream, REST
            except Exception as exc:
                logger.debug("cars tick: %s", exc)
            await tick_forecast(state)
            try:
                from ems.battest import engine as battest_engine
                await battest_engine.tick(state)         # 🧪 test baterie (zámek řízení modulu)
            except Exception as exc:
                logger.debug("battest tick: %s", exc)
            try:
                from ems.bms import balance as bms_balance
                await bms_balance.watchdog()             # ⚖ balancování: řídicí smyčka (API) bez tepu → měnič zpět do Self-Use
            except Exception as exc:
                logger.debug("balance watchdog: %s", exc)
            await tick_planner(state)
            await tick_alerts()
            await tick_force_keepalive(state)
            await tick_inverter_state(state)
            await tick_soc_targets(state)
            await tick_export_guard(state)
            await tick_inverter_limits(state)
            await tick_diag_purge(state)
            await tick_device_watchdog(state, active)
            await tick_island(state)
            try:
                from ems.cells import service as cells_service
                await cells_service.tick(state)
            except Exception as exc:
                logger.debug("cells tick: %s", exc)
            await tick_notify(state)
            try:
                await asyncio.wait_for(stop.wait(), timeout=POLL_INTERVAL)
            except asyncio.TimeoutError:
                pass
    finally:
        for e in active.values():
            try:
                await e["adapter"].close()
            except Exception:
                pass
        await sink.close()
        logger.info("Kolektor zastaven.")


async def tick_forecast(state: dict) -> None:
    """Přepočet predikce výroby (čtecí) — MVP cadence à 3 h."""
    import time as _t
    now = _t.monotonic()
    if now - state.get("last_forecast", -1e9) < 10800:   # 3 h
        return
    state["last_forecast"] = now
    try:
        await pricing_fx.update_daily()
    except Exception as exc:
        logger.debug("ČNB kurz tick: %s", exc)
    try:
        await forecast_service.refresh_all()
    except Exception as exc:
        logger.warning("Forecast tick selhal: %s", exc)


_PV_SNAP_DONE: dict[int, str] = {}


_ALERT_LAST = {"t": 0.0}


async def tick_alerts() -> None:
    import time as _time
    if _time.monotonic() - _ALERT_LAST["t"] < 60:
        return
    _ALERT_LAST["t"] = _time.monotonic()
    try:
        from ems.emsbox import alerts as eb_alerts
        await eb_alerts.evaluate()
    except Exception as exc:
        logger.debug("alert evaluator: %s", exc)


def pick_control(rule_pick, plan_pick, sources: dict):
    """Výběr řídicího zdroje pro modul dle per-modul vypínačů (⏰ schedule / 🧠 planner).
    None = žádný povolený zdroj → modul se nechává na pokoji (příp. jednorázový úklid)."""
    if rule_pick is not None and sources.get("schedule", True):
        return rule_pick
    if sources.get("planner", True):
        return plan_pick
    return None


def should_release(st: dict) -> bool:
    """Uvolnit modul stopem, pokud ho drží vypnutý automatický zdroj (ruční force nech)."""
    return st.get("source") in ("planner", "schedule") and st.get("action") not in (None, "idle")


async def _control_sources_map() -> dict:
    from ems.api.db import list_devices as _ld
    return {d["device_id"]: (d.get("control_sources") or {}) for d in await _ld()}


async def tick_planner(state: dict) -> None:
    """Přepočet plánu (à 30 min) + výkon: enqueue aktuální akce při změně
    pro lokality se zapnutým plánovačem. Force jede BEZ syrového výkonu —
    nabíjení/vybíjení probíhá na nastavených limitech proudu (obejde 43136)."""
    import time as _t
    now = _t.monotonic()
    if now - state.get("last_planner", -1e9) >= 1800:
        state["last_planner"] = now
        try:
            await planner_service.run_all()
        except Exception as exc:
            logger.warning("Planner přepočet selhal: %s", exc)
    # denní snapshot predikce výroby (predikce vs. realita v účtování)
    try:
        from zoneinfo import ZoneInfo as _ZI
        from datetime import datetime as _dt
        _today = _dt.now(_ZI("Europe/Prague")).date().isoformat()
        for _cfg in await planner_db.all_configs():
            _lid = _cfg["locality_id"]
            if _PV_SNAP_DONE.get(_lid) == _today:
                continue
            _fc = await planner_service.today_pv_forecast_kwh(_lid)
            if _fc is not None:
                await planner_db.upsert_pv_forecast_day(_lid, _today, _fc)
                _PV_SNAP_DONE[_lid] = _today
    except Exception as exc:
        logger.debug("PV snapshot: %s", exc)
    try:
        await planner_service.winddown()      # uvolni výstupy u lokalit s vypnutým Smart Control
    except Exception as exc:
        logger.debug("Planner winddown: %s", exc)
    try:
        # v0.84.1: smyčka běží pro VŠECHNY lokality s povelovým povolením — ⏰ časový plán
        # nesmí záviset na globálním vypínači 🧠 plánovače (dřív při enabled=false tiše neběžel)
        controlled = await planner_service.controlled_devices(require_enabled=False)
        if not controlled:
            return
        planner_on_set = set(await planner_db.all_enabled())
        all_devs = [d for ds in controlled.values() for d in ds]
        states = await control_db.get_states(all_devs)
        for lid, devs in controlled.items():
            planner_on = lid in planner_on_set
            ca = await planner_db.current_action(lid) if planner_on else None
            if planner_on and not ca:
                continue
            if not planner_on:   # plánovač vypnut → jeho „plán" je neutrální; řídí jen ⏰ (a ruční)
                ca = {"action": "idle", "battery_kw": 0, "reason": "plánovač vypnut", "deferrable_on": False}
            # ⏰ Časový plán (priorita 2): aktivní pravidla přebíjí plánovač
            blocked_batt = []
            try:
                t_rules = await planner_db.active_time_rules(lid)
                if t_rules:
                    need_sun = any((r.get("cond_sun") or "any") != "any" for r in t_rules)
                    need_soc = any((r.get("cond_soc_op") or "any") != "any" for r in t_rules)
                    need_spot = any((r.get("cond_spot_op") or "any") != "any" for r in t_rules)
                    day_pv_map = {}
                    if need_sun:
                        # STEJNÁ čísla jako karty „Plán dnes/zítra" na dashboardu (snapshot/kompletní dny)
                        from zoneinfo import ZoneInfo as _ZI2
                        from datetime import datetime as _dt2, timedelta as _td2
                        _t0 = _dt2.now(_ZI2("Europe/Prague")).date()
                        fdays = await planner_service.pv_forecast_days_kwh(lid)
                        for _e in fdays or []:
                            if _e["day"] == _t0.isoformat():
                                day_pv_map["today"] = _e["kwh"]
                            elif _e["day"] == (_t0 + _td2(days=1)).isoformat():
                                day_pv_map["tomorrow"] = _e["kwh"]
                    soc_now = await planner_service._soc_now(devs) if need_soc else None
                    spot_kwh = None
                    if need_spot:
                        from ems.outputs.engine import _spot_price
                        sp = await _spot_price()                       # CZK/MWh (OTE, může být záporná)
                        spot_kwh = float(sp) / 1000.0 if sp is not None else None
                    filtered = []
                    blocked_batt = []
                    for r in t_rules:
                        latched = soc_latched = False
                        wk = planner_db.rule_window_key(r)
                        if (r.get("cond_spot_op") or "any") != "any" and not r.get("cond_spot_hold", True):
                            latched = (r.get("latched_window") == wk)
                            if not latched and planner_db.spot_cond_ok(r, spot_kwh):
                                await planner_db.set_rule_latch(r["id"], wk)   # cena OK na vstupu → drž celé okno
                                latched = True
                        # SoC latch („OK na vstupu, drž celé okno") má smysl u spínaných výstupů; u nabíjení/vybíjení
                        # baterie je práh SoC průběžná POJISTKA → nikdy nelatchovat (lekce z auditu 15. 9.:
                        # vybíjení běželo dál pod 25 % jen díky latchi, zastavil ho až backup SoC měniče)
                        soc_latchable = r.get("action") not in ("force_charge", "force_discharge")
                        if soc_latchable and (r.get("cond_soc_op") or "any") != "any" and not r.get("cond_soc_hold", True):
                            soc_latched = (r.get("latched_soc_window") == wk)
                            if not soc_latched and planner_db.soc_cond_ok(r, soc_now):
                                await planner_db.set_rule_latch(r["id"], wk, "latched_soc_window")  # SoC OK na vstupu
                                soc_latched = True
                        _dp = day_pv_map.get(r.get("cond_sun_day") or "today")
                        ev = planner_db.rule_conditions_explain(r, _dp, soc_now, spot_kwh,
                                                                spot_latched=latched, soc_latched=soc_latched)
                        if ev["ok"]:
                            r["_cond_eval"] = ev
                            filtered.append(r)
                        elif ev["conditions"]:
                            logger.debug("Pravidlo %s '%s' blokováno: %s", r["id"], r.get("label") or r["action"], ev["formula"])
                            if r["action"] in ("force_charge", "force_discharge", "stop"):
                                blocked_batt.append({"rule_id": r["id"], "label": r.get("label") or r["action"],
                                                     "window": f"{r['time_from']}–{r['time_to']}", "formula": ev["formula"]})
                    t_rules = filtered
            except Exception:
                t_rules = []
            batt_rule = next((r for r in t_rules if r["action"] in ("force_charge", "force_discharge", "stop")), None)
            out_rules = {}
            for r in t_rules:
                if r["action"] in ("output_on", "output_off") and r.get("target"):
                    try:
                        _lbl = r.get("label") or ""
                        if r.get("_cond_eval") and r["_cond_eval"]["conditions"]:
                            _lbl = f"{_lbl} [{r['_cond_eval']['formula']}]"
                        out_rules[int(r["target"])] = (r["action"] == "output_on", _lbl)
                    except (TypeError, ValueError):
                        pass
            act = ca["action"]
            power_reg = int(round(abs(ca.get("battery_kw") or 0) * 100))   # kW -> registr (10 W/jedn.)
            if batt_rule:
                p_reg = int(round(float(batt_rule.get("power_kw") or 5) * 100))
                lbl = batt_rule.get("label") or "časový plán"
                cond_audit = None
                if batt_rule.get("_cond_eval"):
                    _ev = batt_rule["_cond_eval"]
                    cond_audit = {"formula": _ev["formula"], "logic": _ev["logic"],
                                  "inputs": {c["cond"]: {"value": c.get("value"), "threshold": c.get("threshold"),
                                                          "ok": c["ok"], "latched": c.get("latched", False)}
                                             for c in _ev["conditions"]},
                                  "rule_id": batt_rule["id"], "window": f"{batt_rule['time_from']}–{batt_rule['time_to']}"}
            rule_pick = None
            if batt_rule:
                if batt_rule["action"] == "force_charge":
                    rule_pick = ("force_charge", "force_charge", {"power": p_reg, "source": "schedule", "reason": lbl})
                elif batt_rule["action"] == "force_discharge":
                    rule_pick = ("force_discharge", "force_discharge", {"power": p_reg, "source": "schedule", "reason": lbl})
                else:
                    rule_pick = ("idle", "stop", {"source": "schedule", "reason": lbl})
                if cond_audit:
                    rule_pick[2]["conditions"] = cond_audit
            if act == "charge_grid":
                plan_pick = ("force_charge", "force_charge", {"power": power_reg, "source": "planner"})
            elif act == "discharge_grid":
                plan_pick = ("force_discharge", "force_discharge", {"power": power_reg, "source": "planner"})
            else:
                plan_pick = ("idle", "stop", {"source": "planner"})
            if not batt_rule and blocked_batt:
                plan_pick[2]["schedule_blocked"] = blocked_batt   # proč teď neřídí časový plán (okno aktivní, podmínky NE)
            if not planner_on:
                plan_pick = None          # vypnutý plánovač nikdy nevydává povely (ani stop) — jen ⏰ a úklid po sobě
            src_map = await _control_sources_map()
            try:
                from ems.battest import db as battest_db
                locked = await battest_db.running_modules()
            except Exception:
                locked = set()
            for dev in devs:
                if dev in locked:
                    continue                      # 🧪 běží test baterie — plánovač/⏰ modul nechávají na pokoji
                st = states.get(dev) or {}
                pick = pick_control(rule_pick, plan_pick, src_map.get(dev, {}))
                if pick is None:
                    # oba automatické zdroje pro modul vypnuty → nezasahovat; jen jednorázově
                    # uvolnit, pokud modul ještě drží dřívější force od planneru/plánu
                    if should_release(st):
                        cid = await control_db.enqueue(dev, "stop",
                              {"source": "planner", "reason": "zdroje řízení pro modul vypnuty"}, username="planner")
                        logger.info("planner lok %s modul %s: uvolněn (zdroje vypnuty, povel #%s)", lid, dev, cid)
                    continue
                desired, cmd, params = pick[0], pick[1], dict(pick[2])
                # 🛡 STROP EXPORTU MÁ NEJVYŠŠÍ PRIORITU (pokuty): vybíjení se ořeže/odmítne už při vydání
                if desired == "force_discharge" and params.get("power") is not None:
                    cap_reg, info = await discharge_cap(lid, dev)
                    if cap_reg is not None:
                        if cap_reg < 50:            # < 0,5 kW → vybíjet do sítě teď nelze
                            desired, cmd = "idle", "stop"
                            params = {"source": params.get("source", "planner"),
                                      "reason": f"strop exportu {info['limit_kw']:g} kW: dodávka {info['export_kw']:.1f} kW (FVE {info['pv_kw']:.1f}) → vybíjení do sítě zakázáno"}
                        elif int(params["power"]) > cap_reg:
                            params["power_req"] = int(params["power"])
                            params["power"] = cap_reg
                            params["reason"] = f"{params.get('reason') or ''} · ořez stropem exportu {info['limit_kw']:g} kW (dodávka {info['export_kw']:.1f}, FVE {info['pv_kw']:.1f}) → {cap_reg/100:.1f} kW".strip(" ·")
                # Ruční přebití: po manuálním povelu nech plánovač modul 30 min na pokoji
                # (jinak by planner okamžitě přebil tvůj Stop / ruční zásah).
                since = st.get("since")
                if st.get("source") == "manual" and since is not None:
                    try:
                        from datetime import datetime, timezone
                        s = since if hasattr(since, "tzinfo") else datetime.fromisoformat(since)
                        age = (datetime.now(timezone.utc) - s).total_seconds()
                        stp0 = st.get("params") or {}
                        if isinstance(stp0, str):
                            import json as _json
                            try:
                                stp0 = _json.loads(stp0)
                            except Exception:
                                stp0 = {}
                        # povel s cílem SoC („nabít na 100 %“) plánovač nepřebíjí — ukončí ho tick_soc_targets při dosažení cíle
                        # (lekce 10. 11.: dva ruční povely zrušené po 30 min ještě před dosažením cíle); pojistka 12 h
                        if stp0.get("target_soc") is not None and age < MANUAL_TARGET_MAX_SEC:
                            continue
                        if age < MANUAL_OVERRIDE_SEC:
                            continue
                    except Exception:
                        pass
                cur = st.get("action", "idle")
                # Re-force i při ZMĚNĚ PARAMETRŮ běžícího povelu (lekce 14. 9.: 10→15 kW v ⏰ pravidle
                # se do měniče nepropsalo, protože akce byla stejná). Porovnává se power (reg) a zdroj.
                stp = st.get("params") or {}
                if isinstance(stp, str):
                    import json as _json
                    try:
                        stp = _json.loads(stp)
                    except Exception:
                        stp = {}
                # Porovnávej POŽADAVEK s požadavkem a OŘEZANÝ výkon s ořezaným (lekce 13. 10.: po ořezu stropem
                # se srovnával požadavek 1000 s ořezaným 940 → re-force každých 10 s, „změna výkonu 940→940").
                running_req = stp.get("power_req", stp.get("power"))
                new_req = params.get("power_req", params.get("power"))
                power_diff = (params.get("power") is not None and stp.get("power") is not None
                              and abs(int(stp["power"]) - int(params["power"])) >= 30)   # hystereze 0,3 kW (ořez se mění s FVE)
                changed = (cur == desired and desired in ("force_charge", "force_discharge")
                           and params.get("power") is not None and (running_req != new_req or power_diff)
                           and st.get("source") != "manual")
                if cur != desired or changed:
                    src = params.get("source", "planner")
                    if changed:
                        params["reason"] = f"{params.get('reason') or ''} · změna výkonu {stp.get('power')}→{params.get('power')} (požadavek {running_req}→{new_req})".strip(" ·")
                    cid = await control_db.enqueue(dev, cmd, params, username=src)
                    await control_db.record(src, dev, cmd,
                                            {**params, "reason": params.get("reason") or ca.get("reason")}, True, {"queued": cid})
                    logger.info("%s lok %s modul %s: %s -> %s (%s)", src, lid, dev, cur, desired,
                                params.get("reason") or ca.get("reason"))
            # odložitelný výstup (spirála / bazén / cokoliv přes eWeLink/relé) dle plánu
            cfg = await planner_db.get_config(lid)
            sid = cfg.get("spiral_output_id")
            if sid and planner_on and int(sid) not in out_rules:   # spirálu v okně ⏰ řídí plán času; při vypnutém plánovači nic
                try:
                    from ems.outputs.engine import force_output
                    from ems.outputs import db as out_db
                    want = bool(ca.get("deferrable_on"))
                    reason = f"plán {'ON' if want else 'OFF'}"
                    if not want and bool(cfg.get("spiral_anti_curtail", True)):
                        o = await out_db.get(int(sid))
                        if await planner_service.anti_curtailment(lid, cfg, bool(o and o.get("is_on"))):
                            want = True
                            reason = "anti-ořez (přetok na stropu)"
                    await force_output(int(sid), want, reason,
                                       min_on_s=float(cfg.get("spiral_min_on_min") or 0) * 60,
                                       min_off_s=float(cfg.get("spiral_min_off_min") or 0) * 60)
                except Exception as exc:
                    logger.debug("Planner spirála lok %s: %s", lid, exc)
            # ⏰ časový plán: spínané výstupy (jakýkoliv eWeLink/relé, i mimo spirálu)
            for oid, (want_on, lbl) in out_rules.items():
                try:
                    from ems.outputs.engine import force_output
                    await force_output(oid, want_on, f"časový plán: {lbl or ('ON' if want_on else 'OFF')}")
                except Exception as exc:
                    logger.debug("Časový plán výstup %s lok %s: %s", oid, lid, exc)
            # UVOLNĚNÍ (lekce 14. 9.): výstup sepnutý časovým plánem po konci okna / vypnutí pravidla
            # / vypnutí zdroje nikdo nevypínal (winddown výstupy ⏰ záměrně nechává). Vypni ho, pokud
            # jeho poslední rozhodnutí stále nese „časový plán" (ruční zásah nebo plánovač ho přebil → nech).
            try:
                from ems.outputs import db as outputs_db
                from ems.outputs.engine import force_output
                for o in await outputs_db.list_all():
                    if o.get("locality_id") != lid:
                        continue
                    if o.get("is_on") and int(o["id"]) not in out_rules \
                            and "časový plán" in str(o.get("last_decision") or ""):
                        await force_output(int(o["id"]), False, "časový plán: konec okna / pravidlo neaktivní → vypnuto")
                        logger.info("Časový plán: výstup %s (%s) uvolněn — pravidlo už neplatí", o["id"], o.get("name"))
            except Exception as exc:
                logger.debug("Časový plán uvolnění výstupů lok %s: %s", lid, exc)
    except Exception as exc:
        logger.debug("Planner výkon: %s", exc)


async def _self_heal_igfol(dev: str, state: dict, now: float) -> None:
    """🩹 Samoléčba IGFOL-F: drží-li modul force a měnič spadl do 4121, jednou za 15 min
    provede stop→re-force (empiricky poruchu vždy srovnal). Jen s params.self_heal_igfol=true."""
    heals = state.setdefault("igfol_heals", {})
    if now - heals.get(dev, -1e9) < 900:
        return
    try:
        from ems.api.db import get_pool
        import json as _json
        pool = await get_pool()
        async with pool.acquire() as conn:
            mod = await conn.fetchrow("SELECT params FROM modules WHERE id = $1", dev)
            params = mod["params"] if mod else None
            if isinstance(params, str):
                try:
                    params = _json.loads(params)
                except Exception:
                    params = {}
            if not (params or {}).get("self_heal_igfol"):
                return
            st = await conn.fetchrow("SELECT action FROM control_state WHERE module_id = $1", dev)
            if not st or st["action"] not in ("force_charge", "force_discharge"):
                return
            last = await conn.fetchrow(
                """SELECT action, params FROM control_queue
                   WHERE module_id = $1 AND action IN ('force_charge','force_discharge')
                     AND status = 'done'
                   ORDER BY id DESC LIMIT 1""", dev)
            if not last:
                return
            lp = last["params"]
            if isinstance(lp, str):
                lp = _json.loads(lp)
        heals[dev] = now
        await control_db.enqueue(dev, "stop",
            {"source": "self-heal", "reason": "IGFOL-F samoléčba: restart force"}, username="self-heal")
        fp = dict(lp or {})
        fp["source"] = "self-heal"
        fp["reason"] = "IGFOL-F samoléčba: re-force po 4121"
        await control_db.enqueue(dev, last["action"], fp, username="self-heal")
        logger.warning("IGFOL-F samoléčba: %s stop→%s (výkon %s)", dev, last["action"], fp.get("power"))
    except Exception as exc:
        logger.debug("_self_heal_igfol: %s", exc)


EXPORT_HOUSE_FLOOR_KW = 0.3   # (historicky) jediná „spotřeba", se kterou strop počítal
EXPORT_RESERVE_KW = float(os.getenv("EMS_EXPORT_RESERVE_KW", "0.5"))   # rezerva pod stropem při výpočtu z měřené dodávky


async def discharge_cap(lid: int, dev: str) -> tuple[int | None, dict]:
    """🛡 Maximální povolený výkon vybíjení (reg, 10 W) tak, aby export NEpřekročil strop.
    Od v1.10.4 z MĚŘENÉ dodávky (elektroměr 33130 — veličina, kterou hlídá distributor):
        cap = aktuální vybíjení + (strop − dodávka) − rezerva
    Dřívější „strop − FVE" ignorovalo spotřebu (wallbox, TČ) a při FVE ≥ strop zakazovalo vybíjení,
    i když do sítě šlo jen 4,6 kW z 19,9 (lekce 15. 11.). Při náhlém poklesu odběru hlídač ořeže do 10 s
    (pokuty jdou ze čtvrthodinových průměrů). Bez elektroměru (grid_w None) fallback na FVE pravidlo.
    Vrací (cap_reg | None když strop není nastaven, info). cap 0 = vybíjet do sítě teď nelze."""
    from ems.api.db import aggregate_now
    cfg = await planner_db.get_config(lid) if lid else {}
    limit_kw = float((cfg or {}).get("grid_export_limit_kw") or 0)
    if limit_kw <= 0:
        return None, {}
    agg = await aggregate_now([dev])
    pv_kw = float(agg.get("pv_w") or 0) / 1000.0
    grid_w = agg.get("grid_w")
    export_kw = max(0.0, -float(grid_w or 0) / 1000.0)
    bat_dis_kw = max(0.0, -float(agg.get("battery_w") or 0) / 1000.0)
    if grid_w is None:
        cap_kw = max(0.0, limit_kw - pv_kw + EXPORT_HOUSE_FLOOR_KW)
        basis = "FVE"
    else:
        cap_kw = max(0.0, bat_dis_kw + (limit_kw - export_kw) - EXPORT_RESERVE_KW)
        basis = "dodávka"
    return int(cap_kw * 100), {"limit_kw": limit_kw, "pv_kw": pv_kw, "export_kw": export_kw, "bat_dis_kw": bat_dis_kw, "cap_kw": cap_kw, "basis": basis}


async def tick_export_guard(state: dict) -> None:
    """🛡 Strop exportu při vybíjení: baterie smí vybíjet max spotřeba + limit_exportu − FVE.
    Platí pro force_discharge z jakéhokoli zdroje (⏰, plánovač, ruční). Při překročení sníží výkon
    (power reg), při uvolnění stropu ho vrátí k původnímu požadavku (params.power_req).
    Hystereze 0,3 kW, max 1 zásah / 20 s / modul. Limit = planner_config.grid_export_limit_kw."""
    try:
        from ems.api.db import aggregate_now
        from ems.planner.service import list_devices as _list_devices
        devs = [d for d in await _list_devices() if d.get("adapter") == "solis"]
        if not devs:
            return
        states = await control_db.get_states([d["device_id"] for d in devs])
        last = state.setdefault("export_guard_ts", {})
        now = time.monotonic()
        for d in devs:
            dev = d["device_id"]
            st = states.get(dev) or {}
            if st.get("action") != "force_discharge":
                continue
            p = st.get("params") or {}
            if isinstance(p, str):
                import json as _json
                try:
                    p = _json.loads(p)
                except Exception:
                    p = {}
            cur = p.get("power")
            if cur is None:
                continue
            req = int(p.get("power_req") or cur)          # původní požadavek (reg, 10 W)
            lid = d.get("locality_id")
            cap_reg, info = await discharge_cap(lid, dev)
            if cap_reg is None:
                continue
            limit_kw, export_kw = info["limit_kw"], info["export_kw"]
            # dvě pojistky: (1) strop podle FVE (preventivní), (2) MĚŘENÝ export z 33130 (reaktivní);
            # každý cyklus (10 s), bez čekacího intervalu — pokuty se počítají ze čtvrthodin
            over = export_kw - limit_kw
            want = min(req, cap_reg)
            if over > 0.3:
                want = min(want, max(0, int(cur) - int(over * 100)))
            if want >= int(cur) and over > -0.5:           # zvyšovat jen s rezervou pod stropem
                continue
            if abs(want - int(cur)) < 30:                  # hystereze 0,3 kW
                continue
            if want < 50:                                  # pod 0,5 kW nemá vybíjení smysl → stop
                await control_db.enqueue(dev, "stop", {"source": "target",
                    "reason": f"strop exportu {limit_kw:g} kW: dodávka {export_kw:.1f} kW (FVE {info['pv_kw']:.1f} kW) → vybíjení zastaveno"},
                    username="export-guard")
                logger.warning("Export guard %s: STOP (export %.1f kW, FVE %.1f, limit %.1f)", dev, export_kw, info["pv_kw"], limit_kw)
                continue
            cap_kw = want / 100.0
            last[dev] = now
            newp = {k: v for k, v in p.items() if k not in ("reason",)}
            newp["power"] = want
            newp["power_req"] = req
            newp["reason"] = (f"strop exportu {limit_kw:g} kW: FVE {info['pv_kw']:.1f} kW, měřená dodávka {export_kw:.1f} kW → baterie {want/100:.1f} kW"
                              if want < int(cur) else f"dodávka {export_kw:.1f} kW pod stropem → baterie zpět na {want/100:.1f} kW")
            await control_db.enqueue(dev, "force_discharge", newp, username="export-guard")
            logger.info("Export guard %s: %s → %s reg (export %.1f kW, limit %.1f, req %.1f kW)", dev, cur, want, export_kw, limit_kw, req / 100)
    except Exception as exc:
        logger.debug("tick_export_guard: %s", exc)


async def tick_diag_purge(state: dict) -> None:
    """🔬 Jednou za hodinu smaže diagnostické veličiny (MPPT) starší než DIAG_KEEP_DAYS —
    diagnostika je časově omezená a nemá plnit DB natrvalo."""
    import time as _tm
    now = _tm.monotonic()
    if now - state.get("_diag_purge_ts", 0) < 3600:
        return
    state["_diag_purge_ts"] = now
    try:
        from ems.core.diag import DIAG_METRICS, DIAG_KEEP_DAYS
        from ems.api.db import get_pool
        pool = await get_pool()
        async with pool.acquire() as conn:
            res = await conn.execute(
                "DELETE FROM samples WHERE metric = ANY($1::text[]) AND time < now() - interval '%s days'"
                % DIAG_KEEP_DAYS, list(DIAG_METRICS))
        if res and not res.endswith(" 0"):
            logger.info("diag purge: %s", res)
    except Exception as exc:
        logger.debug("tick_diag_purge: %s", exc)


async def tick_inverter_limits(state: dict) -> None:
    """🔎 Audit: každých 15 min přečte z měniče blok 43070–43074 (export limitation; 43074 = limit ×0,1 kW,
    ověřeno 17. 9. 2026 proti SolisCloud 9,1 kW) — jen pro lokality se zapnutým auditem. Výsledek se
    ukládá běžně do control_queue.result (audit ho odtud vezme)."""
    try:
        last = state.setdefault("inv_limits_ts", 0.0)
        if time.monotonic() - last < 900:
            return
        state["inv_limits_ts"] = time.monotonic()
        from ems.api.db import get_pool as _gp
        from ems.planner.service import list_devices as _list_devices
        pool = await _gp()
        async with pool.acquire() as conn:
            audit_lids = {r["id"] for r in await conn.fetch("SELECT id FROM localities WHERE audit_mode")}
        if not audit_lids:
            return
        for d in await _list_devices():
            if d.get("adapter") == "solis" and d.get("locality_id") in audit_lids:
                await control_db.enqueue(d["device_id"], "read_holding", {"addr": 43070, "count": 5,
                                         "source": "audit", "reason": "export limit měniče (43070–43074)"}, username="audit")
    except Exception as exc:
        logger.debug("tick_inverter_limits: %s", exc)


async def tick_soc_targets(state: dict) -> None:
    """⚡ Cílové SoC ručního force (params.target_soc): nabíjení se zastaví při dosažení cíle
    (vybíjení při poklesu pod cíl). Stop se zařadí jednou (guard v state)."""
    try:
        from ems.planner.service import list_devices as _list_devices
        devs = [d["device_id"] for d in await _list_devices() if d.get("adapter") == "solis"]
        if not devs:
            return
        states = await control_db.get_states(devs)
        done = state.setdefault("soc_target_done", {})
        for dev, st in states.items():
            act = st.get("action")
            p = st.get("params") or {}
            if isinstance(p, str):
                import json as _json
                try:
                    p = _json.loads(p)
                except Exception:
                    p = {}
            tgt = p.get("target_soc")
            if act not in ("force_charge", "force_discharge") or tgt is None:
                done.pop(dev, None)
                continue
            key = f"{act}:{tgt}:{st.get('since')}"
            if done.get(dev) == key:
                continue
            soc = await planner_service._soc_now([dev])
            if soc is None:
                continue
            reached = (act == "force_charge" and soc >= float(tgt)) or (act == "force_discharge" and soc <= float(tgt))
            if reached:
                await control_db.enqueue(dev, "stop",
                    {"source": "target", "reason": f"cíl SoC {tgt} % dosažen ({soc:.0f} %)"}, username="cíl-soc")
                done[dev] = key
                logger.info("SoC cíl: %s %s → stop (SoC %.0f %% / cíl %s %%)", dev, act, soc, tgt)
                try:
                    from ems.alerts import db as alerts_db
                    lid = next((d.get("locality_id") for d in await _list_devices() if d["device_id"] == dev), None)
                    if lid:
                        await alerts_db.record_event(lid, "control", f"Baterie nabita na cíl {tgt} % – {dev}",
                                                     f"ruční nucené nabíjení ukončeno (SoC {soc:.0f} %)")
                except Exception:
                    pass
    except Exception as exc:
        logger.debug("tick_soc_targets: %s", exc)


SOLIS_ALARMS = {"1010": "OV-G-V (přepětí sítě)", "1011": "UN-G-V (podpětí sítě)", "1012": "OV-G-F (frekvence sítě nad mezí)",
                "1013": "UN-G-F (frekvence sítě pod mezí)", "1015": "NO-Grid (bez sítě)", "1018": "OV-G-I (nadproud do sítě)"}


async def tick_inverter_state(state: dict) -> None:
    """Alarm: měnič ve stavu 4121 (interní override — ignoruje force, trickle-nabíjí).
    Event + notifikace s cooldownem 30 min per modul; zotavení zaloguje info."""
    now = asyncio.get_event_loop().time()
    if now - state.get("last_invstate_check", 0) < 60:
        return
    state["last_invstate_check"] = now
    try:
        from ems.api.db import get_pool
        pool = await get_pool()
        async with pool.acquire() as conn:
            rows = await conn.fetch(
                """SELECT DISTINCT ON (s.device_id) s.device_id, s.value, m.locality_id
                   FROM samples s JOIN modules m ON m.id = s.device_id
                   WHERE s.metric = 'inverter_state' AND s.time > now() - interval '5 minutes'
                   ORDER BY s.device_id, s.time DESC""")
        bad = state.setdefault("invstate_bad", {})
        for r in rows:
            dev, val = r["device_id"], int(r["value"])
            if val == 4121:
                if now - bad.get(dev, -1e9) > 1800:
                    bad[dev] = now
                    from ems.alerts import db as alerts_db
                    from ems.notify import dispatch as notify_dispatch
                    await alerts_db.record_event(r["locality_id"], "inverter",
                        f"⚠ Solis alarm IGFOL-F (1019) – {dev}",
                        "Porucha sledování síťového proudu (stav 33095=4121): měnič ignoruje force "
                        "a trickle-nabíjí ze sítě. Případ pro servis — viz diagnostika modulu.")
                    await notify_dispatch.notify_new_alerts()
                await _self_heal_igfol(dev, state, now)
            elif dev in bad:
                del bad[dev]
                logger.info("Měnič %s: stav zpět v normálu (%s)", dev, val)
            # v1.10.7: každý jiný alarmový stav 0x1xxx (hex = kód alarmu Solis, např. 4114 = 0x1012 = OV-G-F)
            # → událost při začátku a při návratu (s dobou trvání). 4121 má vlastní větev výše.
            alarm = state.setdefault("invstate_alarm", {})
            # v1.12.9: kód alarmu Solis je „desítkový v hexu“ (1012, 1019…). Stav 4220 = 0x107C, který měnič hlásí při
            # nuceném nabíjení/vybíjení, alarm není (číslice C) → dřív chodilo „alarm 107C“ + „zpět v normálu“ při každém kroku.
            is_alarm = (val & 0xF000) == 0x1000 and val != 4121 and format(val, "X").isdigit()
            cur = alarm.get(dev)
            if is_alarm and (cur is None or cur["val"] != val):
                alarm[dev] = {"val": val, "since": now}
                code = format(val, "X")
                from ems.alerts import db as alerts_db
                from ems.notify import dispatch as notify_dispatch
                await alerts_db.record_event(r["locality_id"], "inverter",
                    f"⚠ Solis alarm {code} {SOLIS_ALARMS.get(code, '')} – {dev}".replace("  ", " "),
                    f"Stavové slovo 33095 = {val} (0x{code}). Měnič se typicky odpojí od sítě a zálohu "
                    "živí ostrovně; po ~10 min se sám připojí zpět. Detail v Alarm history na displeji.")
                await notify_dispatch.notify_new_alerts()
            elif not is_alarm and cur is not None:
                del alarm[dev]
                from ems.alerts import db as alerts_db
                await alerts_db.record_event(r["locality_id"], "inverter",
                    f"✓ Solis zpět v normálu – {dev}",
                    f"Alarm {format(cur['val'], 'X')} trval ~{max(1, round((now - cur['since']) / 60))} min (stav nyní {val}).")
    except Exception as exc:
        logger.debug("tick_inverter_state: %s", exc)
    try:
        await _tick_op_shutdown(state)
        await _tick_gridprot(state)
    except Exception as exc:
        logger.debug("tick_op_shutdown: %s", exc)


async def _tick_gridprot(state: dict) -> None:
    """v1.14.0: síťová ochrana UF300 — změna stavového registru → provozní událost (s napětím a frekvencí v tu chvíli).
    gridprot_status = bitová maska vybavených stupňů; ukládá se při změně (+ 1× za hodinu stejná hodnota jako „žiju“ — ta událost nedělá)."""
    from zoneinfo import ZoneInfo
    from ems.api.db import get_pool
    pool = await get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """SELECT s.device_id, s.time, s.value, m.locality_id, m.name FROM samples s JOIN modules m ON m.id = s.device_id
               WHERE s.metric = 'gridprot_status' AND s.time > now() - interval '30 minutes'
               ORDER BY s.device_id, s.time""")
        done = state.setdefault("gridprot_done", set())
        tz = ZoneInfo("Europe/Prague")
        prev = None
        for r in rows:
            if prev is not None and prev["device_id"] == r["device_id"] and int(prev["value"]) != int(r["value"]):
                key = (r["device_id"], r["time"])
                from ems.alerts import db as _adb
                if key not in done and (done.add(key) or await _adb.claim_event(f"gridprot|{r['device_id']}|{r['time'].isoformat()}")):
                    near = await conn.fetch(
                        """SELECT DISTINCT ON (metric) metric, value FROM samples WHERE device_id = $1
                           AND metric = ANY($2::text[]) AND time BETWEEN $3::timestamptz - interval '20 seconds' AND $3::timestamptz + interval '20 seconds'
                           ORDER BY metric, abs(extract(epoch FROM time - $3::timestamptz))""",
                        r["device_id"], ["gridprot_voltage_l1", "gridprot_voltage_l2", "gridprot_voltage_l3", "gridprot_frequency"], r["time"])
                    nv = {x["metric"]: float(x["value"]) for x in near}
                    u = " / ".join(f"{nv[k]:.1f}" for k in ("gridprot_voltage_l1", "gridprot_voltage_l2", "gridprot_voltage_l3") if k in nv)
                    f = f"{nv['gridprot_frequency']:.2f} Hz" if "gridprot_frequency" in nv else "—"
                    back = int(r["value"]) == 0
                    names = ["U< (podpětí 1)", "U<< (podpětí 2)", "U>> (nadpětí 2)", "U>>> (nadpětí 3)", "f< (podfrekvence 1)",
                             "f<< (podfrekvence 2)", "f> (nadfrekvence 1)", "U> (nadpětí 1, desetiminutový průměr)", "f>> (nadfrekvence 2)"]
                    stages = lambda v: ", ".join(n for i, n in enumerate(names) if int(v) >> i & 1) or "žádný"
                    from ems.alerts import db as alerts_db
                    from ems.notify import dispatch as notify_dispatch
                    await alerts_db.record_event(r["locality_id"], "inverter",
                        (f"✅ Síťová ochrana UF300: zpět bez poruchy – {r['name'] or r['device_id']}" if back
                         else f"⚠ Síťová ochrana UF300 vybavila: {stages(r['value'])} – {r['name'] or r['device_id']}"),
                        f"{r['time'].astimezone(tz):%d. %m. %H:%M:%S}: vybavené stupně nyní: {stages(r['value'])} (předtím: {stages(prev['value'])}). "
                        f"Napětí L1/L2/L3 {u or '—'} V, frekvence {f}. Při poruše ochrana rozpíná stykač; po odeznění ho sepne až po "
                        "nastavené době znovupřipojení (z výroby 20 minut), kterou ukazuje veličina „čas do připojení“.")
                    await notify_dispatch.notify_new_alerts()
            prev = r


async def _tick_op_shutdown(state: dict) -> None:
    """v1.10.10: řízené vypnutí měniče (Solis 33121 bit 2) → provozní událost s časem a délkou.
    Metrika inverter_op_status se ukládá při změně; hledá se úsek „bit2 nastaven … návrat do normálu (bit0)“."""
    from zoneinfo import ZoneInfo
    from ems.api.db import get_pool
    pool = await get_pool()
    async with pool.acquire() as conn:
        rows = await conn.fetch(
            """SELECT s.device_id, s.time, s.value, m.locality_id FROM samples s JOIN modules m ON m.id = s.device_id
               WHERE s.metric = 'inverter_op_status' AND s.time > now() - interval '30 minutes'
               ORDER BY s.device_id, s.time""")
    done = state.setdefault("opshut_done", set())
    by_dev: dict = {}
    for r in rows:
        by_dev.setdefault(r["device_id"], []).append(r)
    tz = ZoneInfo("Europe/Prague")
    for dev, rs in by_dev.items():
        start = None
        for i, r in enumerate(rs):
            v = int(r["value"])
            if v & 4 and start is None and (i == 0 or not int(rs[i - 1]["value"]) & 4):
                start = r
            elif start is not None and (v & 1) and not (v & 6):
                key = (dev, start["time"])
                from ems.alerts import db as alerts_db
                if key not in done and (done.add(key) or await alerts_db.claim_event(f"opshut|{dev}|{start['time'].isoformat()}")):
                    secs = (r["time"] - start["time"]).total_seconds()
                    from ems.notify import dispatch as notify_dispatch
                    await alerts_db.record_event(start["locality_id"], "inverter",
                        f"⚠ Solis: řízené vypnutí měniče {secs:.0f} s – {dev}",
                        f"{start['time'].astimezone(tz):%d. %m. %H:%M:%S} → {r['time'].astimezone(tz):%H:%M:%S}: provozní stav 33121 hlásil "
                        "„control shutdown“ (bit 2) a pak inicializaci. Výstup měniče včetně ZÁLOHY byl po tu dobu bez napětí; "
                        "síť přitom může být v pořádku a alarm nevzniká. Bývá to vlastní přepnutí měniče (na pilotu denně při ranním náběhu panelů "
                        "kolem 170 V na prvním stringu), dálkové vypnutí, nebo restart měniče.")
                    await notify_dispatch.notify_new_alerts()
                start = None


async def tick_force_keepalive(state: dict) -> None:
    """Deadman: 43135 se po ~5 min nuluje → každé 4 min přiťukni aktivní force,
    aby vynucené nabíjení/vybíjení nespadlo (a dashboard nelhal)."""
    import time as _t
    now = _t.monotonic()
    if now - state.get("last_keepalive_check", 0.0) < 60:
        return
    state["last_keepalive_check"] = now
    try:
        solis = [d["device_id"] for d in await list_devices() if d.get("adapter") == "solis"]
        if not solis:
            return
        states = await control_db.get_states(solis)
        poked = state.setdefault("force_poked", {})
        import time as _w
        wall = _w.time()
        for mod, st in states.items():
            act = st.get("action")
            if act in ("force_charge", "force_discharge"):
                mode = 1 if act == "force_charge" else 2
                if wall - poked.get(mod, 0.0) > 240:
                    await control_db.enqueue(mod, "force_poke", {"mode": mode}, username="keepalive")
                    poked[mod] = wall
            else:
                poked.pop(mod, None)
    except Exception as exc:
        logger.debug("force keepalive: %s", exc)


async def tick_notify(state: dict) -> None:
    """Rozeslání notifikací o nových výstrahách (e-mail) à 5 min."""
    import time as _t
    now = _t.monotonic()
    if now - state.get("last_notify", -1e9) < 60:
        return
    state["last_notify"] = now
    try:
        await notify_dispatch.notify_new_alerts()
    except Exception as exc:
        logger.warning("Notify dispatch selhal: %s", exc)


async def _latest_soc(device_id: str):
    """Poslední SoC celého úložiště (battery_soc), případně průměr packů."""
    from ems.api.db import get_pool
    pool = await get_pool()
    async with pool.acquire() as conn:
        v = await conn.fetchval(
            "SELECT value FROM samples WHERE device_id=$1 AND metric='battery_soc' "
            "AND time > now() - interval '10 minutes' ORDER BY time DESC LIMIT 1", device_id)
        if v is None:
            v = await conn.fetchval(
                "SELECT avg(value) FROM (SELECT DISTINCT ON (metric) value FROM samples "
                "WHERE device_id=$1 AND metric IN ('battery_soc_1','battery_soc_2') "
                "AND time > now() - interval '10 minutes' ORDER BY metric, time DESC) t", device_id)
    return float(v) if v is not None else None


async def evaluate_spot_discharge(price, skip_devices=None) -> None:
    """Spotové auto-vybíjení do sítě (Solis force_discharge).

    Hystereze: zapni při spot ≥ price_on, vypni při spot < price_off.
    Podlaha SoC: nevybíjej pod soc_floor (a vypni, když na ni klesne).
    Respektuje plánovač (skip) i ruční override (MANUAL_OVERRIDE_SEC).
    Vlastní povely jdou se source='spot' (ručně/Stop jde přebít kdykoli).
    """
    if price is None:
        return
    from datetime import datetime, timezone
    skip = set(skip_devices or [])
    rules = await control_db.list_spot_rules_enabled()
    if not rules:
        return
    states = await control_db.get_states([r["module_id"] for r in rules])
    try:
        from ems.battest import db as _bt_db
        locked = await _bt_db.running_modules()
    except Exception:
        locked = set()
    for r in rules:
        dev = r["module_id"]
        if dev in skip or dev in locked:           # plánovač má přednost; 🧪 test baterie blokuje vše
            continue
        st = states.get(dev) or {}
        # ruční přebití: po manuálním povelu nech modul chvíli na pokoji
        since = st.get("since")
        if st.get("source") == "manual" and since:
            try:
                s = since if hasattr(since, "tzinfo") else datetime.fromisoformat(since)
                if (datetime.now(timezone.utc) - s).total_seconds() < MANUAL_OVERRIDE_SEC:
                    continue
            except Exception:
                pass
        soc = await _latest_soc(dev)
        cur = st.get("action", "idle")
        floor = float(r["soc_floor"])
        if bool(r["active"]):
            low_soc = soc is not None and soc <= floor
            if price < float(r["price_off"]) or low_soc:
                if cur == "force_discharge" and st.get("source") in (None, "spot"):
                    reason = (f"SoC {soc:.0f}% ≤ podlaha {floor:.0f}%" if low_soc
                              else f"spot {price:.0f} < vyp {float(r['price_off']):.0f} Kč/MWh")
                    prm = {"source": "spot", "name": "Spotové vybíjení", "reason": reason,
                           "values": {"spot": round(price), "vyp_pod": float(r["price_off"]),
                                      "SoC_%": (round(soc, 1) if soc is not None else None), "podlaha_SoC_%": floor}}
                    cmd_id = await control_db.enqueue(dev, "stop", prm, username="spot")
                    await control_db.record("spot", dev, "stop", prm, True, {"queued": cmd_id})
                    logger.info("Spot-vybíjení %s STOP: %s", dev, reason)
                await control_db.set_spot_rule_active(dev, False)
        else:
            if price >= float(r["price_on"]) and (soc is None or soc > floor):
                if cur != "force_discharge":
                    power_reg = int(round(float(r["power_kw"]) * 100))
                    reason = f"spot {price:.0f} ≥ zap {float(r['price_on']):.0f} Kč/MWh"
                    prm = {"power": power_reg, "source": "spot", "name": "Spotové vybíjení", "reason": reason,
                           "values": {"spot": round(price), "zap_od": float(r["price_on"]),
                                      "vykon_kW": float(r["power_kw"]),
                                      "SoC_%": (round(soc, 1) if soc is not None else None), "podlaha_SoC_%": floor}}
                    cmd_id = await control_db.enqueue(dev, "force_discharge", prm, username="spot")
                    await control_db.record("spot", dev, "force_discharge", prm, True, {"queued": cmd_id})
                    logger.info("Spot-vybíjení %s START %.1f kW: %s", dev, float(r["power_kw"]), reason)
                await control_db.set_spot_rule_active(dev, True)


async def evaluate_spot_precharge(skip_devices=None) -> None:
    """Předchystání baterie na spotové vybíjení: nabij ZE SÍTĚ v nejlevnějších slotech
    v pásmu L h před vysokým oknem, na energii odpovídající prodeji, s ekonomickou pojistkou.
    Respektuje plánovač (skip), ruční override; vybíjení ve svém okně má přednost."""
    from datetime import datetime, timezone, timedelta
    from zoneinfo import ZoneInfo
    import math
    pr = ZoneInfo("Europe/Prague")
    skip = set(skip_devices or [])
    rules = [r for r in await control_db.list_spot_rules_enabled() if r.get("precharge_enabled")]
    if not rules:
        return
    slots = await market_db.future_slots(24)
    if len(slots) < 2:
        return
    now = datetime.now(timezone.utc)
    devs_meta = await list_devices()
    states = await control_db.get_states([r["module_id"] for r in rules])
    EFF = 0.9
    for r in rules:
        dev = r["module_id"]
        if dev in skip:
            continue
        st = states.get(dev) or {}
        if st.get("action") == "force_discharge":      # vybíjení běží → předchystání nech být
            await control_db.set_precharge_active(dev, False)
            continue
        since = st.get("since")                          # ruční override
        if st.get("source") == "manual" and since:
            try:
                s = since if hasattr(since, "tzinfo") else datetime.fromisoformat(since)
                if (now - s).total_seconds() < MANUAL_OVERRIDE_SEC:
                    continue
            except Exception:
                pass
        loc_id = next((d.get("locality_id") for d in devs_meta if d["device_id"] == dev), None)
        try:
            cap = float((await planner_db.get_config(loc_id))["capacity_kwh"]) if loc_id else 52.8
        except Exception:
            cap = 52.8
        price_on = float(r["price_on"]); floor = float(r["soc_floor"])
        L = float(r.get("precharge_hours") or 3); pwr = float(r.get("precharge_power_kw") or 10)
        min_spread = float(r.get("precharge_min_spread") or 0); max_buy = float(r.get("precharge_max_buy") or 0)
        dis_pwr = float(r["power_kw"])

        async def _stop_precharge(reason):
            if r.get("precharge_active") and st.get("action") == "force_charge" and st.get("source") in (None, "spot"):
                prm = {"source": "spot", "name": "Předchystání baterie", "reason": reason}
                cid = await control_db.enqueue(dev, "stop", prm, username="spot")
                await control_db.record("spot", dev, "stop", prm, True, {"queued": cid})
            await control_db.set_precharge_active(dev, False)

        # 1) nejbližší BUDOUCÍ vysoké okno (souvislé sloty ≥ price_on)
        win = []
        for s in slots:
            if s["slot"] <= now:
                continue
            if s["price"] >= price_on:
                if not win or (s["slot"] - win[-1]["slot"]).total_seconds() <= 16 * 60:
                    win.append(s)
                else:
                    break
            elif win:
                break
        if not win:
            await _stop_precharge("předchystání: žádné drahé okno v dohledu")
            continue
        t_high = win[0]["slot"]
        sell_price = sum(s["price"] for s in win) / len(win)
        win_hours = len(win) * 0.25

        # 2) energie k prodeji → cílový SoC
        usable = max(0.0, (100.0 - floor) / 100.0 * cap)
        e_sell = min(dis_pwr * win_hours, usable)
        target = min(100.0, floor + (e_sell / EFF) / cap * 100.0)
        soc = await _latest_soc(dev)
        if soc is None:
            soc = floor
        if soc >= target - 1.0:
            await _stop_precharge(f"předchystání hotovo (SoC {soc:.0f}% ≥ cíl {target:.0f}%)")
            continue

        # 3) pásmo L h před oknem + nejlevnější sloty s ekonomickou pojistkou
        pre = [s for s in slots if (t_high - timedelta(hours=L)) <= s["slot"] < t_high]
        ok = [s for s in pre if (sell_price - s["price"]) >= min_spread and (max_buy <= 0 or s["price"] <= max_buy)]
        need_kwh = (target - soc) / 100.0 * cap / EFF
        n = max(1, math.ceil(need_kwh / (pwr * 0.25)))
        chosen = {s["slot"] for s in sorted(ok, key=lambda x: x["price"])[:n]}

        # 4) je teď nabíjecí slot?
        cur = next((s for s in slots if s["slot"] <= now < s["slot"] + timedelta(minutes=15)), None)
        if cur is not None and cur["slot"] in chosen:
            if st.get("action") != "force_charge":
                reason = (f"předchystání: levný slot {cur['price']:.0f} Kč/MWh → cíl SoC {target:.0f}% "
                          f"(prodej {t_high.astimezone(pr):%H:%M} @ ~{sell_price:.0f})")
                prm = {"power": int(round(pwr * 100)), "source": "spot", "name": "Předchystání baterie", "reason": reason,
                       "values": {"slot_cena": round(cur["price"]), "prodej_cena": round(sell_price),
                                  "cil_SoC_%": round(target), "SoC_%": round(soc, 1),
                                  "spread": round(sell_price - cur["price"])}}
                cid = await control_db.enqueue(dev, "force_charge", prm, username="spot")
                await control_db.record("spot", dev, "force_charge", prm, True, {"queued": cid})
                logger.info("Předchystání %s START %.1f kW: %s", dev, pwr, reason)
            await control_db.set_precharge_active(dev, True)
        else:
            await _stop_precharge("předchystání: mimo levný slot")


async def evaluate_spot_charge(price, skip_devices=None) -> None:
    """Auto-nabíjení ZE SÍTĚ podle spotu (levné/záporné ceny, hlavně když FVE nestíhá).
    Hystereze: zapni při spot ≤ charge_price_on, vypni při spot > charge_price_off; strop SoC.
    Plánovač/ruční override mají přednost; vybíjení má přednost před nabíjením."""
    if price is None:
        return
    from datetime import datetime, timezone
    skip = set(skip_devices or [])
    rules = [r for r in await control_db.list_spot_rules_enabled() if r.get("charge_enabled")]
    if not rules:
        return
    states = await control_db.get_states([r["module_id"] for r in rules])
    for r in rules:
        dev = r["module_id"]
        if dev in skip:
            continue
        st = states.get(dev) or {}
        if st.get("action") == "force_discharge":      # vybíjení má přednost
            await control_db.set_charge_active(dev, False)
            continue
        since = st.get("since")
        if st.get("source") == "manual" and since:
            try:
                s = since if hasattr(since, "tzinfo") else datetime.fromisoformat(since)
                if (datetime.now(timezone.utc) - s).total_seconds() < MANUAL_OVERRIDE_SEC:
                    continue
            except Exception:
                pass
        soc = await _latest_soc(dev)
        ceiling = float(r["charge_soc_ceiling"])
        cur = st.get("action", "idle")
        if bool(r["charge_active"]):
            high_soc = soc is not None and soc >= ceiling
            if price > float(r["charge_price_off"]) or high_soc:
                if cur == "force_charge" and st.get("source") in (None, "spot"):
                    reason = (f"SoC {soc:.0f}% ≥ strop {ceiling:.0f}%" if high_soc
                              else f"spot {price:.0f} > vyp {float(r['charge_price_off']):.0f} Kč/MWh")
                    prm = {"source": "spot", "name": "Spotové nabíjení", "reason": reason,
                           "values": {"spot": round(price), "vyp_nad": float(r["charge_price_off"]),
                                      "SoC_%": (round(soc, 1) if soc is not None else None), "strop_SoC_%": ceiling}}
                    cid = await control_db.enqueue(dev, "stop", prm, username="spot")
                    await control_db.record("spot", dev, "stop", prm, True, {"queued": cid})
                    logger.info("Spot-nabíjení %s STOP: %s", dev, reason)
                await control_db.set_charge_active(dev, False)
        else:
            if price <= float(r["charge_price_on"]) and (soc is None or soc < ceiling):
                if cur != "force_charge":
                    power_reg = int(round(float(r["charge_power_kw"]) * 100))
                    reason = f"spot {price:.0f} ≤ zap {float(r['charge_price_on']):.0f} Kč/MWh (levné/záporné)"
                    prm = {"power": power_reg, "source": "spot", "name": "Spotové nabíjení", "reason": reason,
                           "values": {"spot": round(price), "zap_do": float(r["charge_price_on"]),
                                      "vykon_kW": float(r["charge_power_kw"]),
                                      "SoC_%": (round(soc, 1) if soc is not None else None), "strop_SoC_%": ceiling}}
                    cid = await control_db.enqueue(dev, "force_charge", prm, username="spot")
                    await control_db.record("spot", dev, "force_charge", prm, True, {"queued": cid})
                    logger.info("Spot-nabíjení %s START %.1f kW: %s", dev, float(r["charge_power_kw"]), reason)
                await control_db.set_charge_active(dev, True)


async def evaluate_spot_winddown(skip_devices=None) -> None:
    """Zastaví spotovou akci u pravidel, kde byla funkce VYPNUTA, ale modul ji ještě vykonává
    (po vypnutí zatržítka kolektor přestal pravidlo vyhodnocovat → nikdo by neposlal stop)."""
    skip = set(skip_devices or [])
    rules = await control_db.list_spot_rules_winddown()
    if not rules:
        return
    states = await control_db.get_states([r["module_id"] for r in rules])
    for r in rules:
        dev = r["module_id"]
        if dev in skip:
            continue
        st = states.get(dev) or {}
        action = st.get("action"); src = st.get("source")
        # vyčisti příznaky podle toho, co je vypnuté
        if r["active"] and not r["enabled"]:
            await control_db.set_spot_rule_active(dev, False)
        if r["charge_active"] and not r["charge_enabled"]:
            await control_db.set_charge_active(dev, False)
        if r["precharge_active"] and not r["precharge_enabled"]:
            await control_db.set_precharge_active(dev, False)
        # pokud měnič řídí někdo jiný (ruční/plánovač), nezasahuj
        if src not in (None, "spot"):
            continue
        stop = (action == "force_discharge" and not r["enabled"]) or \
               (action == "force_charge" and not r["charge_enabled"] and not r["precharge_enabled"])
        if stop:
            prm = {"source": "spot", "name": "Spotová automatika", "reason": "funkce vypnuta uživatelem → stop"}
            cid = await control_db.enqueue(dev, "stop", prm, username="spot")
            await control_db.record("spot", dev, "stop", prm, True, {"queued": cid})
            logger.info("Spot wind-down %s: %s → stop", dev, action)


async def tick_market_and_automation(state: dict) -> None:
    import time as _t
    # obnova spotové ceny (živý feed, pokud není ruční override)
    now = _t.monotonic()
    if now - state.get("last_market", 0.0) >= MARKET_REFRESH:
        state["last_market"] = now
        try:
            st = await market_db.get_state()
            # Sloty: každých 30 min, nebo hned když pro dnešek/zítřek (po 13:00) chybí — šetří zdroj
            # (3 dotazy / 5 min byly zbytečné a mohly přispět k bloku IP 25. 10.).
            need = (now - state.get("last_slots", -1e9) >= 1800) or not await market_db.has_slots_for_today(
                include_tomorrow=__import__("datetime").datetime.now().hour >= 13)
            if need:
                state["last_slots"] = now
                slots = await fetch_day_slots()
                if slots:
                    await market_db.upsert_slots(slots)
            if not st.get("manual"):
                price = await fetch_current_price_czk()
                if price is None:           # zdroj mlčí → aktuální cena ze slotů v DB (OTE/cache)
                    price = await market_db.current_slot_price()
                if price is not None:
                    await market_db.set_live_price(price)
        except Exception as exc:
            logger.warning("Obnova trhu selhala: %s", exc)
    # vyhodnocení automatizace s aktuální cenou (kromě modulů řízených plánovačem)
    try:
        st = await market_db.get_state()
        controlled = await planner_service.controlled_devices()
        skip = [d for devs in controlled.values() for d in devs]
        await evaluate_all(st.get("price"), skip_devices=skip)
    except Exception as exc:
        logger.warning("Automatizace selhala: %s", exc)
    # útlum: zastav spotové akce u pravidel, jejichž funkce byla vypnuta
    try:
        await evaluate_spot_winddown(skip_devices=skip)
    except Exception as exc:
        logger.warning("Útlum spotové automatiky selhal: %s", exc)
    # spotové auto-vybíjení do sítě (Solis force_discharge, hystereze + podlaha SoC)
    try:
        await evaluate_spot_discharge(st.get("price"), skip_devices=skip)
    except Exception as exc:
        logger.warning("Spotové vybíjení selhalo: %s", exc)
    # předchystání baterie ze sítě před vysokým spotem
    try:
        await evaluate_spot_precharge(skip_devices=skip)
    except Exception as exc:
        logger.warning("Předchystání baterie selhalo: %s", exc)
    # auto-nabíjení ze sítě podle spotu (levné/záporné ceny)
    try:
        await evaluate_spot_charge(st.get("price"), skip_devices=skip)
    except Exception as exc:
        logger.warning("Spotové nabíjení selhalo: %s", exc)
    # spínání kontaktu dle SOC (hystereze)
    try:
        await evaluate_outputs()
    except Exception as exc:
        logger.warning("Spínání kontaktu selhalo: %s", exc)

    # plánované odstávky distribuce – 1× denně v nastavenou hodinu (pražský čas)
    import datetime as _dt
    from zoneinfo import ZoneInfo as _ZI
    try:
        _hour = int(os.getenv("EMS_OUTAGE_HOUR", "7"))
    except ValueError:
        _hour = 7
    _now = _dt.datetime.now(_ZI("Europe/Prague"))
    _day = _now.date().isoformat()
    if _now.hour >= _hour and state.get("last_outage_day") != _day:
        state["last_outage_day"] = _day
        try:
            await refresh_outages_all()
        except Exception as exc:
            logger.warning("Refresh odstávek selhal: %s", exc)


def main() -> None:
    asyncio.run(run())


if __name__ == "__main__":
    main()
