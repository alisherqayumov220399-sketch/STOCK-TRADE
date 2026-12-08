// O‘zbekcha ovoz (ElevenLabs connector): qismlarga bo‘lish, narx, generatsiya va faqat ruxsat etilgan vositalar.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadClient, simRun } from './helpers/client.js';

const AIO = loadClient();
const VO = AIO.voice;
const PV = AIO.providers;

test('chunkLines: qismlar chegaradan oshmaydi, matn yo‘qolmaydi', async () => {
  const run = await simRun(AIO);
  const rep = AIO.report.build(run);
  for (const mode of ['short', 'full']) {
    const lines = AIO.report.toSpeech(rep, mode);
    const ch = VO.chunkLines(lines);
    assert.ok(ch.every((c) => c.text.length <= VO.CHUNK && c.labels.length));
    const norm = (x) => x.replace(/\s+/g, '');
    assert.equal(norm(ch.map((c) => c.text).join('')), norm(lines.map((l) => l.text).join('')));
  }
  assert.equal(VO.chunkLines(AIO.report.toSpeech(rep, 'short')).length, 1, 'qisqa xulosa bitta qism');
});

function mockMcp(calls, { fail = false } = {}) {
  return {
    listTools: async () => ({ servers: [{ server: VO.SERVER, authStatus: 'ok' }] }),
    callTool: async (server, tool, input) => {
      calls.push({ server, tool, input });
      if (tool === 'creative_generate_speech' && input.estimate_only) return { payload: { flow_id: 'F1', estimate: { credits: input.prompt.length, price_cents: input.prompt.length / 50 } } };
      if (tool === 'creative_generate_speech') return { payload: JSON.stringify({ flow_id: 'F1', session_ids: ['S' + calls.length], poll_after_seconds: 0 }) };
      if (tool === 'creative_get_flow_run_status') {
        if (fail) return { payload: { all_completed: true, has_failures: true } };
        const n = calls.filter((c) => c.tool === tool).length;
        if (n % 2 === 1) return { payload: { all_completed: false, poll_after_seconds: 0 } };
        return { payload: { all_completed: true, has_failures: false, media: [{ kind: 'audio', url: 'https://elevenlabsusercontent.com/x/content.mp3?Expires=1796720400&Sig=1', duration_secs: 13.9 }] } };
      }
      throw new Error('kutilmagan vosita ' + tool);
    },
  };
}

test('estimate + generate: o‘zbekcha model, bitta variant, faqat ikki vosita', async () => {
  const calls = [];
  PV.resetCaps();
  globalThis.claude = { use: async (n) => (n === 'mcp' ? mockMcp(calls) : null) };
  const st = await VO.status();
  assert.equal(st.available, true);
  const chunks = [{ text: 'Birinchi qism.', labels: ['Kirish'] }, { text: 'Ikkinchi qism.', labels: ['10. Yakuniy xulosa'] }];
  const est = await VO.estimate(chunks, VO.VOICES[0].id);
  assert.equal(est.credits, 28);
  assert.equal(est.flowId, 'F1');
  const r = await VO.generate(chunks, VO.VOICES[0].id, { flowId: est.flowId });
  assert.equal(r.parts.length, 2);
  assert.ok(r.parts.every((p) => p.url.startsWith('https://') && p.expiresAt === 1796720400000 && p.duration === 13.9));
  const gen = calls.filter((c) => c.tool === 'creative_generate_speech');
  assert.ok(gen.every((c) => c.input.model_id === 'eleven_v4' && c.input.generations_count === 1 && c.input.voice_id === VO.VOICES[0].id));
  assert.ok(calls.every((c) => c.server === VO.SERVER && VO.TOOLS.includes(c.tool)));
  delete globalThis.claude;
  PV.resetCaps();
});

test('generate: xato ochiq aytiladi, connector bo‘lmasa mavjud emas', async () => {
  PV.resetCaps();
  globalThis.claude = { use: async (n) => (n === 'mcp' ? mockMcp([], { fail: true }) : null) };
  await assert.rejects(VO.generate([{ text: 'x', labels: ['a'] }], VO.VOICES[0].id), (e) => e.code === 'failed');
  delete globalThis.claude;
  PV.resetCaps();
  assert.equal((await VO.status()).available, false);
});
