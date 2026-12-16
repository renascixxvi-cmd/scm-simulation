/**
 * AI Autonomous Operations Engine — 3-Tier Governance
 * Level 1 — Autonomous: Executes safe optimizations automatically & records audit log.
 * Level 2 — Human-in-the-Loop: Proposes action cards requiring explicit owner approval.
 * Level 3 — Advisory & Briefing: 3-store optimal restock routing, root-cause diagnosis,
 *           and natural-language Q&A (optional external LLM API + full deterministic fallback).
 */

import { MENU_CATALOG } from '../config/stores.js';
import { formatSimTime, formatKRW } from '../core/stateStore.js';

let aiCardSeq = 1;

export class AiOpsEngine {
  constructor(dataAdapter) {
    this.dataAdapter = dataAdapter;
    this.lastEvalSimSec = 0;
  }

  step(stateStore) {
    const now = stateStore.simTimeSec;
    // Evaluate rules every 20 sim-seconds
    if (now - this.lastEvalSimSec < 20) return;
    this.lastEvalSimSec = now;

    this.runLevel1Autonomous(stateStore);
    this.runLevel2Proposals(stateStore);
    this.updateLevel3Advisory(stateStore);
  }

  // =========================================================================
  // LEVEL 1: AUTONOMOUS EXECUTION (Safe, zero-risk optimizations)
  // =========================================================================
  runLevel1Autonomous(stateStore) {
    const now = stateStore.simTimeSec;

    stateStore.getStoreList().forEach((st) => {
      // 1A. Empty store > 12 min -> HVAC Eco + dim lights
      if (st.emptyDurationMin >= 12 && (st.hvac.mode === 'cool' || st.hvac.mode === 'heat' || !st.lights.dimmed)) {
        this.dataAdapter.sendCommand(st.id, 'set_hvac', { mode: 'eco', targetTempC: 26.0 });
        this.dataAdapter.sendCommand(st.id, 'set_lights', { dimmed: true });
        this.logAutonomous(
          stateStore,
          st.id,
          `${st.code} 무인 상태 ${Math.round(st.emptyDurationMin)}분 지속 -> 냉난방 절전(Eco) 전환 및 조명 감광`
        );
      }

      // 1B. CO2 > 1050ppm or Temp > target + 2.8C -> Boost cooling/ventilation
      if (st.customers.length > 0 && (st.env.co2Ppm > 1050 || st.env.tempC > st.hvac.targetTempC + 2.8)) {
        if (st.hvac.mode !== 'cool' || st.hvac.targetTempC > 22.0) {
          this.dataAdapter.sendCommand(st.id, 'set_hvac', { mode: 'cool', targetTempC: 21.5 });
          this.logAutonomous(
            stateStore,
            st.id,
            `${st.code} 실내 CO2(${Math.round(st.env.co2Ppm)}ppm)·온도(${st.env.tempC.toFixed(1)}°C) 상승 -> 냉방·환기 자동 강화 (21.5°C)`
          );
        }
      }

      // 1C. Ingredient depletion -> Auto sold-out affected menus on kiosk
      if (st.inventory.iceKg <= 0.25) {
        const iceMenus = MENU_CATALOG.filter((m) => m.requiresIce && !st.kiosk.soldOutMenuIds.includes(m.id));
        if (iceMenus.length > 0) {
          iceMenus.forEach((m) => {
            this.dataAdapter.sendCommand(st.id, 'toggle_menu_soldout', { menuId: m.id, soldOut: true });
          });
          this.logAutonomous(
            stateStore,
            st.id,
            `${st.code} 얼음 잔량 임계(${st.inventory.iceKg.toFixed(1)}kg) -> 키오스크 아이스 음료 ${iceMenus.length}종 자동 일시품절`
          );
        }
      }

      if (st.inventory.cups <= 0) {
        const unSold = MENU_CATALOG.filter((m) => !st.kiosk.soldOutMenuIds.includes(m.id));
        if (unSold.length > 0) {
          unSold.forEach((m) => {
            this.dataAdapter.sendCommand(st.id, 'toggle_menu_soldout', { menuId: m.id, soldOut: true });
          });
          this.logAutonomous(
            stateStore,
            st.id,
            `${st.code} 일회용 컵 소진 -> 키오스크 전 메뉴 자동 품절 처리`
          );
        }
      }

      // 1D. Vending Drop Sensor Jam -> Auto-lock jammed slot & auto-refund
      st.vending.slots.forEach((sl) => {
        if (sl.jammed && !sl.locked) {
          this.dataAdapter.sendCommand(st.id, 'vending_toggle_lock', { slotId: sl.id, locked: true });
          this.logAutonomous(
            stateStore,
            st.id,
            `${st.code} 자판기 [${sl.name}] 투출 센서 걸림 감지 -> 해당 슬롯 자동 잠금 및 결제 자동 취소`
          );
        }

        // 1E. Near-expiry fresh snack (D-1) -> Auto apply 30% closing discount to prevent full waste
        if (sl.stock > 0 && sl.expiryDays <= 1 && sl.discountPct === 0 && !sl.locked) {
          this.dataAdapter.sendCommand(st.id, 'vending_set_discount', { slotId: sl.id, discountPct: 30 });
          this.logAutonomous(
            stateStore,
            st.id,
            `${st.code} 자판기 [${sl.name}] 소비기한 임박(D-${sl.expiryDays}) -> 마감 할인 30% 자동 적용 (${sl.price.toLocaleString('ko-KR')}원)`
          );
        }
      });
      // 2E. Kiosk PG Latency Critical -> Propose remote kiosk app restart
      if (st.kiosk.status === 'critical' || st.kiosk.pgLatencyMs >= 800) {
        const dedupeKey = `kiosk-lag-${st.id}`;
        if (!this.hasPendingCard(stateStore, dedupeKey)) {
          this.addPendingCard(stateStore, {
            dedupeKey,
            storeId: st.id,
            storeCode: st.code,
            severity: 'danger',
            title: `${st.code} 키오스크 통신 지연(${Math.round(st.kiosk.pgLatencyMs)}ms) 원격 재시작`,
            diagnosis: `PG 응답 지연으로 결제 대기열이 정체되고 기회손실이 누적 중입니다.`,
            impact: '약 15초간 키오스크 앱 재시작 후 응답 속도(115ms) 즉시 정상화',
            actionLabel: '키오스크 앱 재시작 승인',
            command: { storeId: st.id, type: 'restart_kiosk', payload: {} },
          });
        }
      }

      // 2F. Ice Maker Overheat Warning/Critical -> Propose cycle reset
      if (st.iceMaker.overheating && st.iceMaker.condenserTempC >= 46) {
        const dedupeKey = `ice-heat-${st.id}`;
        if (!this.hasPendingCard(stateStore, dedupeKey)) {
          this.addPendingCard(stateStore, {
            dedupeKey,
            storeId: st.id,
            storeCode: st.code,
            severity: 'warning',
            title: `${st.code} 제빙기 응축기 과열(${st.iceMaker.condenserTempC.toFixed(1)}°C) 사이클 리셋`,
            diagnosis: `응축기 온도 상승으로 얼음 생산 효율이 ${st.iceMaker.productionRatePct}%로 저하되었습니다.`,
            impact: '원격 제빙 사이클 리셋 및 다음 순회 시 필터 청소 항목 등록',
            actionLabel: '제빙 사이클 리셋 승인',
            command: { storeId: st.id, type: 'reset_icemaker', payload: {} },
          });
        }
      }
    });
  }

  logAutonomous(stateStore, storeId, message) {
    // Avoid duplicate consecutive logs within 3 sim-minutes
    const recent = stateStore.ai.autonomousLogs[0];
    if (recent && recent.message === message && stateStore.simTimeSec - recent.simTimeSec < 180) {
      return;
    }
    stateStore.ai.autonomousLogs.unshift({
      id: `l1-${aiCardSeq++}`,
      simTimeSec: stateStore.simTimeSec,
      storeId,
      message,
    });
    if (stateStore.ai.autonomousLogs.length > 25) stateStore.ai.autonomousLogs.pop();
    stateStore.recordEvent(storeId, 'ai', `[AI 자동] ${message}`);
  }

  // =========================================================================
  // LEVEL 2: HUMAN-IN-THE-LOOP (Action Cards awaiting owner approval)
  // =========================================================================
  runLevel2Proposals(stateStore) {
    stateStore.getStoreList().forEach((st) => {
      // 2A. Machine fault or predictive warning/critical -> Propose Remote Reboot / Rinse
      st.machines.forEach((m) => {
        if (m.status === 'fault' || m.status === 'warning' || m.status === 'critical') {
          const dedupeKey = `machine-${st.id}-${m.id}-${m.status}`;
          if (!this.hasPendingCard(stateStore, dedupeKey)) {
            const isFault = m.status === 'fault';
            const actionType = isFault ? 'reboot_machine' : 'rinse_machine';
            const actionLabel = isFault ? '원격 리부트 실행' : '원격 세척(Rinse) 실행';
            this.addPendingCard(stateStore, {
              dedupeKey,
              storeId: st.id,
              storeCode: st.code,
              severity: isFault ? 'danger' : 'warning',
              title: `${st.code} ${m.label} ${isFault ? '장애 복구 리부트' : '추출 지연 예방 세척'} 승인 요청`,
              diagnosis: isFault
                ? `${m.faultCode || '기기 오류'} 감지 (압력 ${m.brewPressureBar.toFixed(1)}bar, 보일러 ${m.boilerTempC.toFixed(1)}°C). 현재 키오스크 대기 ${st.kiosk.queueLength}명.`
                : `1샷 추출 시간 ${m.shotTimeSec.toFixed(1)}초로 정상(25초) 대비 지연. 완전 고장 전 예방 세척 권장.`,
              impact: isFault
                ? '약 45초간 리부트 후 정상 복구 (이탈률 감소 예상)'
                : '약 30초 세척 후 추출 속도 및 음료 품질 정상화',
              actionLabel,
              command: { storeId: st.id, type: actionType, payload: { machineId: m.id } },
            });
          }
        }
      });

      // 2B. Unpaid long-stay customer -> Propose polite TTS broadcast
      const unpaidList = st.customers.filter((c) => c.unpaidLongStay);
      if (unpaidList.length > 0) {
        const dedupeKey = `unpaid-${st.id}`;
        if (!this.hasPendingCard(stateStore, dedupeKey)) {
          this.addPendingCard(stateStore, {
            dedupeKey,
            storeId: st.id,
            storeCode: st.code,
            severity: 'warning',
            title: `${st.code} 비구매 장기 체류(${unpaidList.length}명) 정중 안내 방송`,
            diagnosis: `키오스크 결제 이력이 없는 착석 객체 ${unpaidList.length}명이 15분 이상 좌석을 점유 중입니다.`,
            impact: '매장 스피커 TTS 송출로 자연스러운 주문 유도 또는 퇴장 촉진',
            actionLabel: '안내 TTS 송출 승인',
            command: {
              storeId: st.id,
              type: 'broadcast_tts',
              payload: {
                message: '안녕하세요, 고객님. 쾌적한 매장 이용을 위해 1인 1음료 주문을 부탁드립니다.',
              },
            },
          });
        }
      }

      // 2C. Ice maker fault -> Propose remote reset
      if (st.iceMaker.status === 'fault') {
        const dedupeKey = `icemaker-${st.id}`;
        if (!this.hasPendingCard(stateStore, dedupeKey)) {
          this.addPendingCard(stateStore, {
            dedupeKey,
            storeId: st.id,
            storeCode: st.code,
            severity: 'danger',
            title: `${st.code} 제빙기 중단 원격 재가동 승인`,
            diagnosis: `제빙기 생산 중단으로 얼음 잔량 ${st.inventory.iceKg.toFixed(1)}kg (예상 소진 ${st.inventoryEtaMin.ice}분).`,
            impact: '제빙기 원격 리셋으로 시간당 얼음 생산 즉시 재개',
            actionLabel: '제빙기 원격 리셋',
            command: { storeId: st.id, type: 'reset_icemaker', payload: {} },
          });
        }
      }

      // 2D. Vending Cooling Anomaly -> Propose selective lock of chilled slots (keep ambient snacks open)
      const unlockedChilled = st.vending.slots.filter((sl) => sl.chilled && !sl.locked && sl.stock > 0);
      if ((st.vending.coolingFault || st.vending.internalTempC > 8.5) && unlockedChilled.length > 0) {
        const dedupeKey = `vm-cool-${st.id}`;
        if (!this.hasPendingCard(stateStore, dedupeKey)) {
          this.addPendingCard(stateStore, {
            dedupeKey,
            storeId: st.id,
            storeCode: st.code,
            severity: 'danger',
            title: `${st.code} 자판기 냉각 이상(${st.vending.internalTempC.toFixed(1)}°C) 냉장 슬롯 선별 중단`,
            diagnosis: `내부 온도가 적정 냉장 범위(4°C)를 이탈했습니다. 상온 스낵은 유지하고 변질 위험 냉장·신선 슬롯 ${unlockedChilled.length}개만 선별 판매 중단할까요?`,
            impact: '식중독·변질 클레임 사전 차단 및 상온 스낵 매출 유지',
            actionLabel: '냉장 슬롯만 판매 중단',
            command: { storeId: st.id, type: 'vending_lock_chilled', payload: {} },
          });
        }
      }
      // 2E. Kiosk PG Latency Critical -> Propose remote kiosk app restart
      if (st.kiosk.status === 'critical' || st.kiosk.pgLatencyMs >= 800) {
        const dedupeKey = `kiosk-lag-${st.id}`;
        if (!this.hasPendingCard(stateStore, dedupeKey)) {
          this.addPendingCard(stateStore, {
            dedupeKey,
            storeId: st.id,
            storeCode: st.code,
            severity: 'danger',
            title: `${st.code} 키오스크 통신 지연(${Math.round(st.kiosk.pgLatencyMs)}ms) 원격 재시작`,
            diagnosis: `PG 응답 지연으로 결제 대기열이 정체되고 기회손실이 누적 중입니다.`,
            impact: '약 15초간 키오스크 앱 재시작 후 응답 속도(115ms) 즉시 정상화',
            actionLabel: '키오스크 앱 재시작 승인',
            command: { storeId: st.id, type: 'restart_kiosk', payload: {} },
          });
        }
      }

      // 2F. Ice Maker Overheat Warning/Critical -> Propose cycle reset
      if (st.iceMaker.overheating && st.iceMaker.condenserTempC >= 46) {
        const dedupeKey = `ice-heat-${st.id}`;
        if (!this.hasPendingCard(stateStore, dedupeKey)) {
          this.addPendingCard(stateStore, {
            dedupeKey,
            storeId: st.id,
            storeCode: st.code,
            severity: 'warning',
            title: `${st.code} 제빙기 응축기 과열(${st.iceMaker.condenserTempC.toFixed(1)}°C) 사이클 리셋`,
            diagnosis: `응축기 온도 상승으로 얼음 생산 효율이 ${st.iceMaker.productionRatePct}%로 저하되었습니다.`,
            impact: '원격 제빙 사이클 리셋 및 다음 순회 시 필터 청소 항목 등록',
            actionLabel: '제빙 사이클 리셋 승인',
            command: { storeId: st.id, type: 'reset_icemaker', payload: {} },
          });
        }
      }
    });
  }

  hasPendingCard(stateStore, dedupeKey) {
    return stateStore.ai.pendingActions.some((c) => c.dedupeKey === dedupeKey);
  }

  addPendingCard(stateStore, card) {
    stateStore.ai.pendingActions.unshift({
      id: `l2-${aiCardSeq++}`,
      createdAtSimSec: stateStore.simTimeSec,
      ...card,
    });
    if (stateStore.ai.pendingActions.length > 10) stateStore.ai.pendingActions.pop();
    stateStore.recordEvent(card.storeId, card.severity, `[승인요청] ${card.title}`);
  }

  approveAction(stateStore, cardId) {
    const idx = stateStore.ai.pendingActions.findIndex((c) => c.id === cardId);
    if (idx === -1) return;
    const [card] = stateStore.ai.pendingActions.splice(idx, 1);
    const { storeId, type, payload } = card.command;
    this.dataAdapter.sendCommand(storeId, type, payload);

    stateStore.ai.resolvedActions.unshift({
      ...card,
      decision: 'approved',
      resolvedAtSimSec: stateStore.simTimeSec,
    });
    if (stateStore.ai.resolvedActions.length > 15) stateStore.ai.resolvedActions.pop();
    stateStore.recordEvent(storeId, 'ai', `[승인완료] ${card.actionLabel}`);
  }

  rejectAction(stateStore, cardId) {
    const idx = stateStore.ai.pendingActions.findIndex((c) => c.id === cardId);
    if (idx === -1) return;
    const [card] = stateStore.ai.pendingActions.splice(idx, 1);
    stateStore.ai.resolvedActions.unshift({
      ...card,
      decision: 'rejected',
      resolvedAtSimSec: stateStore.simTimeSec,
    });
    if (stateStore.ai.resolvedActions.length > 15) stateStore.ai.resolvedActions.pop();
  }

  // =========================================================================
  // LEVEL 3: ADVISORY (Optimal 3-Store Route, Cross-Metric Briefing & Q&A)
  // =========================================================================
  updateLevel3Advisory(stateStore) {
    const stores = stateStore.getStoreList();

    // 1. Optimal 3-store visit order based on earliest critical resource ETA (including vending restock/expiry)
    const route = stores
      .map((st) => {
        const vmNearExp = st.vending.slots.some((sl) => sl.stock > 0 && sl.expiryDays <= 1);
        const vmEta = vmNearExp ? 60 : st.vending.stockPct < 35 ? 110 : 320;
        const items = [
          { label: '컵', eta: st.inventoryEtaMin.cups, pct: Math.round((st.inventory.cups / st.config.inventoryMax.cups) * 100) },
          { label: '얼음', eta: st.inventoryEtaMin.ice, pct: Math.round((st.inventory.iceKg / st.config.inventoryMax.iceKg) * 100) },
          { label: '원두', eta: st.inventoryEtaMin.beans, pct: Math.round((st.inventory.beansG / st.config.inventoryMax.beansG) * 100) },
          { label: '쓰레기통', eta: st.inventoryEtaMin.trash, pct: Math.round(st.trash.fillPct) },
          { label: vmNearExp ? '자판기(기한임박 회수)' : '자판기 보충', eta: vmEta, pct: st.vending.stockPct },
        ];
        items.sort((a, b) => a.eta - b.eta);
        const bottleneck = items[0];
        return {
          storeId: st.id,
          code: st.code,
          name: st.name,
          minEtaMin: bottleneck.eta,
          bottleneckLabel: bottleneck.label,
          bottleneckPct: bottleneck.pct,
          urgency: bottleneck.eta < 90 ? 'danger' : bottleneck.eta < 180 ? 'warning' : 'normal',
        };
      })
      .sort((a, b) => a.minEtaMin - b.minEtaMin);

    stateStore.ai.restockRoute = route;

    // Dead SKU detection across vending machines
    const allSlots = stores.flatMap((st) => st.vending.slots.map((sl) => ({ storeCode: st.code, ...sl })));
    const deadSku = [...allSlots].sort((a, b) => a.soldToday - b.soldToday)[0];
    const totalSavedRev = stores.reduce((s, x) => s + x.finance.abandonmentSavedRevenue, 0);

    // 2. Dynamic multi-factor briefing
    const totalRev = stores.reduce((s, x) => s + x.finance.grossRevenue, 0);
    const totalProfit = stores.reduce((s, x) => s + x.finance.operatingProfit, 0);
    const worstProfitStore = [...stores].sort((a, b) => a.finance.operatingProfit - b.finance.operatingProfit)[0];
    const highestPowerStore = [...stores].sort((a, b) => b.power.currentKw - a.power.currentKw)[0];
    const topRoute = route[0];

    stateStore.ai.briefingSummary =
      `현재(${formatSimTime(stateStore.simTimeSec)}) 3개 지점 누적 매출 ${formatKRW(totalRev)}, ` +
      `추정 영업이익 ${formatKRW(totalProfit)}이며, 멀티 자판기가 대기 이탈자 흡수로 ${formatKRW(totalSavedRev)}의 매출을 방어했습니다. ` +
      `최우선 방문 지점은 ${topRoute.code}(${topRoute.bottleneckLabel}, 임계 ${topRoute.minEtaMin >= 999 ? '여유' : `${topRoute.minEtaMin}분`})입니다. ` +
      (deadSku ? `저회전 품목(Dead SKU)으로 ${deadSku.storeCode} [${deadSku.name}]이 포착되어 상권 맞춤 대체 입고를 권장합니다.` : '');
  }

  /**
   * Natural-language Q&A grounded in live 3-store telemetry.
   * Uses external LLM API if configured, otherwise runs rich deterministic analysis.
   */
  async answerQuestion(stateStore, question) {
    const q = (question || '').trim();
    if (!q) return '';

    const contextSummary = this.buildLiveContextPrompt(stateStore);

    // Optional external LLM API call if user supplied an API key
    if (stateStore.ai.externalApiKey && stateStore.ai.externalProvider !== 'fallback') {
      try {
        const reply = await this.callExternalLlm(stateStore.ai.externalProvider, stateStore.ai.externalApiKey, contextSummary, q);
        if (reply) return reply;
      } catch (err) {
        return `[외부 LLM 호출 실패: ${err.message} -> 내부 규칙 엔진으로 대체 응답]\n\n` + this.deterministicAnswer(stateStore, q);
      }
    }

    return this.deterministicAnswer(stateStore, q);
  }

  buildLiveContextPrompt(stateStore) {
    const stores = stateStore.getStoreList().map((st) => ({
      지점: `${st.code} ${st.name}`,
      매출: Math.round(st.finance.grossRevenue),
      영업이익: Math.round(st.finance.operatingProfit),
      BEP달성률: `${st.finance.bepAchievementPct.toFixed(1)}%`,
      재실인원: st.customers.length,
      비구매장기체류: st.spatial.unpaidLongStayCount,
      이탈률: `${st.spatial.abandonmentRatePct.toFixed(1)}%`,
      온도: `${st.env.tempC.toFixed(1)}C`,
      CO2: `${Math.round(st.env.co2Ppm)}ppm`,
      전력: `${st.power.currentKw.toFixed(2)}kW`,
      컵잔량: `${st.inventory.cups}개(${st.inventoryEtaMin.cups}분)`,
      얼음잔량: `${st.inventory.iceKg.toFixed(1)}kg(${st.inventoryEtaMin.ice}분)`,
      쓰레기통: `${Math.round(st.trash.fillPct)}%(${st.inventoryEtaMin.trash}분)`,
    }));
    return `시각: ${formatSimTime(stateStore.simTimeSec)}\n지점 현황: ${JSON.stringify(stores)}`;
  }

  async callExternalLlm(provider, apiKey, context, question) {
    const systemText = '당신은 무인 카페 3개 지점 통합 관제 AI입니다. 제공된 실시간 데이터만 근거로 간결하고 실무적으로 한국어로 답변하세요.';
    if (provider === 'openai') {
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
        body: JSON.stringify({
          model: 'gpt-4o-mini',
          messages: [
            { role: 'system', content: systemText },
            { role: 'user', content: `${context}\n\n질문: ${question}` },
          ],
          max_tokens: 320,
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return data.choices?.[0]?.message?.content || '';
    }
    if (provider === 'gemini') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `${systemText}\n\n${context}\n\n질문: ${question}` }] }],
        }),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return data.candidates?.[0]?.content?.parts?.[0]?.text || '';
    }
    return '';
  }

  deterministicAnswer(stateStore, q) {
    const stores = stateStore.getStoreList();
    const low = q.toLowerCase();

    if (low.includes('순회') || low.includes('방문') || low.includes('보충') || low.includes('재고') || low.includes('쓰레기')) {
      const routeText = stateStore.ai.restockRoute
        .map((r, i) => `${i + 1}순위 ${r.code}(${r.name}): ${r.bottleneckLabel} ${r.bottleneckPct}% (예상 임계 ${r.minEtaMin >= 999 ? '여유' : `${r.minEtaMin}분`})`)
        .join('\n');
      return `[3지점 최적 순회 동선 분석]\n${routeText}\n\n권장 조치: 1순위 지점부터 컵·얼음·원두 보충 및 쓰레기통 교체를 진행하세요.`;
    }

    if (low.includes('수익') || low.includes('매출') || low.includes('이익') || low.includes('돈') || low.includes('손익')) {
      const lines = stores.map((st) =>
        `${st.code}(${st.name}): 매출 ${formatKRW(st.finance.grossRevenue)} / 영업이익 ${formatKRW(st.finance.operatingProfit)} / BEP ${st.finance.bepAchievementPct.toFixed(0)}% (이탈률 ${st.spatial.abandonmentRatePct.toFixed(1)}%)`
      );
      const totalProfit = stores.reduce((s, st) => s + st.finance.operatingProfit, 0);
      return `[실시간 3지점 수익성 진단]\n${lines.join('\n')}\n\n통합 추정 영업이익은 ${formatKRW(totalProfit)}입니다. 이탈률이 높은 지점의 머신 상태와 3호점 고정비 대비 회전율을 우선 점검하세요.`;
    }

    if (low.includes('전력') || low.includes('전기') || low.includes('온도') || low.includes('냉방') || low.includes('에어컨') || low.includes('공기')) {
      const lines = stores.map((st) =>
        `${st.code}: ${st.power.currentKw.toFixed(2)}kW (누적 ${st.power.todayKwh.toFixed(1)}kWh, ${formatKRW(st.finance.electricityCost)}) | 실내 ${st.env.tempC.toFixed(1)}°C / CO2 ${Math.round(st.env.co2Ppm)}ppm / HVAC ${st.hvac.mode.toUpperCase()}`
      );
      return `[전력·공조 통합 진단]\n${lines.join('\n')}\n\n재실 인원이 없는 지점은 Eco 절전 모드로, CO2가 1000ppm을 초과하는 지점은 냉방·환기 강화를 권장합니다.`;
    }

    if (low.includes('비구매') || low.includes('체류') || low.includes('이상') || low.includes('고장') || low.includes('위험')) {
      const issues = [];
      stores.forEach((st) => {
        st.machines.forEach((m) => {
          if (m.status !== 'online') issues.push(`${st.code} ${m.label}: ${m.status.toUpperCase()} (${m.faultCode || `추출 ${m.shotTimeSec.toFixed(1)}초`})`);
        });
        if (st.iceMaker.status !== 'online') issues.push(`${st.code} 제빙기 중단`);
        if (st.spatial.unpaidLongStayCount > 0) issues.push(`${st.code} 비구매 장기 체류 ${st.spatial.unpaidLongStayCount}명`);
        if (st.trash.fillPct >= 80) issues.push(`${st.code} 쓰레기통 포화 임박(${Math.round(st.trash.fillPct)}%)`);
      });
      if (issues.length === 0) return '현재 3개 지점 모두 설비 및 고객 이상 징후 없이 정상 가동 중입니다.';
      return `[실시간 이상 징후 요약]\n- ${issues.join('\n- ')}\n\n우측 AI 관제실 Level 2 승인 카드에서 원격 복구 또는 안내 방송을 즉시 실행할 수 있습니다.`;
    }

    return stateStore.ai.briefingSummary + '\n\n(팁: "순회 동선", "수익성 분석", "전력·온도", "이상 징후" 등을 물어보시면 실시간 지표 기반으로 상세 답변합니다.)';
  }
}
