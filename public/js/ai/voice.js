/* O‘zbekcha ovoz: ElevenLabs (foydalanuvchining claude.ai “Elevenlabs MCP” connectori orqali).
 * Front-end kalit saqlamaydi: connector foydalanuvchi hisobi bilan ishlaydi va uning ElevenLabs kreditini sarflaydi.
 * Artefakt xavfsizlik siyosati tashqi audioni sahifa ichida o‘ynatishga ruxsat bermaydi,
 * shuning uchun tayyor MP3 yangi oynada ochiladigan havola sifatida beriladi. */
(function (root) {
  'use strict';
  const AIO = (root.AIO = root.AIO || {});
  const U = AIO.util;
  const PV = AIO.providers;
  const VO = (AIO.voice = {});

  VO.SERVER = 'Elevenlabs MCP';
  VO.TOOLS = ['creative_generate_speech', 'creative_get_flow_run_status'];
  VO.MODEL = 'eleven_v4'; // o‘zbek tilini qo‘llaydigan model (2026-12-08 da /v1/models orqali tekshirilgan)
  /** ElevenLabs kutubxonasidagi o‘zbekcha ovozlar (creative_list_voices, language=uz). */
  VO.VOICES = [
    { id: 'agoC45V78njTIxYzwmSb', name: 'Davronbek', note: 'erkak, jurnalist' }, // standart ovoz (foydalanuvchi tanlovi)
    { id: 'cfWx14ZbaEUT4BjIA5tH', name: 'Mirjalol', note: 'erkak, xotirjam, analitik' },
    { id: 'IluxroSWBqNzncj4b13Q', name: 'Xurshid', note: 'erkak, yangiliklar' },
    { id: 'dQR1p9Ft6NUixxE7xn1l', name: 'Dilzoda', note: 'ayol, yumshoq' },
  ];
  VO.CHUNK = 3500; // bitta generatsiya uchun belgilar chegarasi (model chegarasidan ancha past)

  /** O‘qish qatorlarini (report.toSpeech) ≤ CHUNK belgili qismlarga birlashtirish. */
  VO.chunkLines = (lines, max = VO.CHUNK) => {
    const out = [];
    let cur = '';
    let labels = [];
    for (const l of lines) {
      const t = l.text.trim();
      if (!t) continue;
      if (cur && cur.length + 1 + t.length > max) {
        out.push({ text: cur, labels });
        cur = '';
        labels = [];
      }
      if (t.length > max) {
        // juda uzun qator: gap chegarasida bo‘lamiz
        let rest = t;
        while (rest.length > max) {
          let cut = rest.lastIndexOf('. ', max);
          if (cut < max / 2) cut = rest.lastIndexOf(' ', max);
          if (cut <= 0) cut = max;
          out.push({ text: rest.slice(0, cut + 1).trim(), labels: [l.label] });
          rest = rest.slice(cut + 1).trim();
        }
        cur = rest;
        labels = [l.label];
        continue;
      }
      cur = cur ? cur + ' ' + t : t;
      if (!labels.includes(l.label)) labels.push(l.label);
    }
    if (cur) out.push({ text: cur, labels });
    return out;
  };

  const call = async (tool, input) => {
    if (!VO.TOOLS.includes(tool)) throw { code: 'tool_not_allowed' }; // faqat e’lon qilingan vositalar
    const mcp = await PV.cap('mcp');
    if (!mcp) throw { code: 'capability_disabled' };
    const res = await mcp.callTool(VO.SERVER, tool, input);
    const p = PV.asObj(res && res.payload !== undefined ? res.payload : res);
    if (!p || typeof p !== 'object') throw { code: 'bad_response', message: 'ElevenLabs javobi o‘qilmadi.' };
    if (p.error || p.isError) throw { code: 'tool_error', message: String(p.error && p.error.message ? p.error.message : p.error || 'ElevenLabs xatosi') };
    return p;
  };

  VO.status = async () => {
    const mcp = await PV.cap('mcp');
    if (!mcp) return { available: false, note: 'Faqat Claude ichida ishlaydi.' };
    try {
      const lt = await mcp.listTools(VO.SERVER);
      const srv = (lt.servers || []).find((s) => s.server === VO.SERVER);
      if (!srv) return { available: false, note: 'Elevenlabs MCP connector topilmadi (claude.ai → Settings → Connectors).' };
      if (srv.authStatus === 'needs_reauth') return { available: false, note: 'Elevenlabs MCP connectoriga qayta kirish kerak (claude.ai → Settings → Connectors).' };
      return { available: true, note: 'Ulangan' };
    } catch (e) {
      return { available: false, note: PV.mcpMessage ? PV.mcpMessage(e) : 'Tekshirib bo‘lmadi' };
    }
  };

  /** Narxni oldindan bilish: hech narsa yaratilmaydi va kredit sarflanmaydi. */
  VO.estimate = async (chunks, voiceId) => {
    let credits = 0;
    let cents = 0;
    let flowId = null;
    for (const c of chunks) {
      const p = await call('creative_generate_speech', { prompt: c.text, model_id: VO.MODEL, voice_id: voiceId, generations_count: 1, estimate_only: true, ...(flowId ? { flow_id: flowId } : {}) });
      flowId = flowId || p.flow_id || null;
      const e = p.estimate || {};
      credits += U.isNum(+e.credits) ? +e.credits : 0;
      cents += U.isNum(+e.price_cents) ? +e.price_cents : 0;
    }
    return { credits: Math.round(credits), usd: cents / 100, flowId, chars: chunks.reduce((a, c) => a + c.text.length, 0) };
  };

  /** Havolaning amal qilish muddati (URL dagi Expires, soniyada). */
  VO.expiresAt = (url) => {
    const m = /[?&]Expires=(\d{9,11})/.exec(String(url || ''));
    return m ? +m[1] * 1000 : null;
  };
  const pickMedia = (p) => {
    const m = (p.media || []).find((x) => x && x.kind === 'audio' && /^https:\/\//.test(String(x.url || '')));
    if (m) return { url: m.url, duration: +m.duration_secs || null };
    const g = (p.generations || []).find((x) => x && x.status === 'completed' && /^https:\/\//.test(String(x.thumbnail_url || x.content_url || '')));
    return g ? { url: g.thumbnail_url || g.content_url, duration: +g.duration_secs || null } : null;
  };

  /** Ovoz yaratish: har qism uchun bitta generatsiya, so‘ng tayyor bo‘lguncha holatini so‘rash. */
  VO.generate = async (chunks, voiceId, { flowId = null, onProgress, isCancelled, timeoutMs = 240000 } = {}) => {
    const out = [];
    for (let i = 0; i < chunks.length; i++) {
      if (isCancelled && isCancelled()) throw { code: 'cancelled' };
      if (onProgress) onProgress({ part: i + 1, of: chunks.length, phase: 'start' });
      const start = await call('creative_generate_speech', { prompt: chunks[i].text, model_id: VO.MODEL, voice_id: voiceId, generations_count: 1, ...(flowId ? { flow_id: flowId } : {}) });
      flowId = start.flow_id || flowId;
      const sessions = start.session_ids || (start.results || []).map((r) => r.session_id).filter(Boolean);
      if (!flowId || !sessions.length) throw { code: 'bad_response', message: 'ElevenLabs generatsiyani boshlamadi.' };
      let wait = Math.max(2, +start.poll_after_seconds || 3) * 1000;
      const t0 = Date.now();
      let media = null;
      while (!media) {
        if (Date.now() - t0 > timeoutMs) throw { code: 'timeout', message: 'Ovoz tayyorlanishi juda uzoq davom etdi. ElevenLabs saytidagi “Flows” bo‘limida tekshiring.' };
        await U.sleep(wait);
        const st = await call('creative_get_flow_run_status', { flow_id: flowId, session_ids: sessions });
        if (st.has_failures) throw { code: 'failed', message: 'ElevenLabs ovozni yarata olmadi (kredit yetmasligi yoki xizmat xatosi bo‘lishi mumkin).' };
        if (st.all_completed) {
          media = pickMedia(st);
          if (!media) throw { code: 'bad_response', message: 'Tayyor audio havolasi topilmadi.' };
        }
        wait = Math.max(2, +st.poll_after_seconds || 3) * 1000;
      }
      out.push({ part: i + 1, labels: chunks[i].labels, url: media.url, duration: media.duration, expiresAt: VO.expiresAt(media.url) });
      if (onProgress) onProgress({ part: i + 1, of: chunks.length, phase: 'done' });
    }
    return { parts: out, flowId };
  };
})(typeof window !== 'undefined' ? window : globalThis);
