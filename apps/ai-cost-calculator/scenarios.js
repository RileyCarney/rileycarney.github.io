/* Workload presets: params -> per-run usage shape. Pure UMD module. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AiScenarios = factory();
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function n(v) { v = Number(v); return isFinite(v) && v >= 0 ? v : 0; }
  function F(id, label, def, step) { return { id: id, label: label, def: def, step: step || 1 }; }

  var LIST = [
    {
      id: 'chat', name: 'Chat / assistant', run: 'one conversation',
      fields: [F('turns', 'Turns per conversation', 8), F('userTok', 'Avg user message (tokens)', 120), F('replyTok', 'Avg reply (tokens)', 350), F('sysTok', 'System prompt (tokens)', 300), F('runs', 'Conversations per day', 20)],
      formula: 'Each turn resends the whole history: input(turn i) = system + i*user + (i-1)*reply. Output = turns*reply.',
      shape: function (p) {
        var T = Math.max(1, Math.round(n(p.turns))), u = n(p.userTok), r = n(p.replyTok), s = n(p.sysTok), inp = 0;
        for (var i = 1; i <= T; i++) inp += s + i * u + (i - 1) * r;
        return { input: inp, output: T * r, calls: T };
      }
    },
    {
      id: 'agent', name: 'Coding agent', run: 'one task',
      fields: [F('steps', 'Tool-call loops per task', 25), F('ctxTok', 'Context sent per loop (tokens)', 30000), F('outTok', 'Output per loop (tokens)', 600), F('runs', 'Tasks per day', 6)],
      formula: 'input = loops*context; output = loops*output. Large repeated prefix: raise "cached %" to model prompt caching.',
      shape: function (p) { var s = Math.max(1, n(p.steps)); return { input: s * n(p.ctxTok), output: s * n(p.outTok), calls: s }; }
    },
    {
      id: 'rag', name: 'RAG Q&A', run: 'one query',
      fields: [F('chunks', 'Retrieved chunks', 6), F('chunkTok', 'Chunk size (tokens)', 500), F('qTok', 'Question + prompt (tokens)', 250), F('aTok', 'Answer (tokens)', 300), F('runs', 'Queries per day', 200)],
      formula: 'input = prompt + chunks*chunkSize; output = answer.',
      shape: function (p) { return { input: n(p.qTok) + n(p.chunks) * n(p.chunkTok), output: n(p.aTok), calls: 1 }; }
    },
    {
      id: 'summarize', name: 'Summarise documents', run: 'one document',
      fields: [F('docTok', 'Document size (tokens)', 12000), F('ratio', 'Summary ratio (%)', 5), F('runs', 'Documents per day', 30)],
      formula: 'input = document + 200 instruction tokens; output = document * ratio.',
      shape: function (p) { return { input: n(p.docTok) + 200, output: n(p.docTok) * n(p.ratio) / 100, calls: 1 }; }
    },
    {
      id: 'batch', name: 'Batch classification', run: 'one item', batch: true,
      fields: [F('itemTok', 'Item size (tokens)', 400), F('promptTok', 'Instruction (tokens)', 150), F('labelTok', 'Output label (tokens)', 10), F('runs', 'Items per day', 5000)],
      formula: 'input = instruction + item; output = label. Batch API discount is switched on by default.',
      shape: function (p) { return { input: n(p.itemTok) + n(p.promptTok), output: n(p.labelTok), calls: 1 }; }
    },
    {
      id: 'vision', name: 'Vision (images in)', run: 'one request',
      fields: [F('images', 'Images per request', 2), F('imgTok', 'Tokens per image (approx.)', 1000), F('pTok', 'Prompt (tokens)', 200), F('aTok', 'Answer (tokens)', 300), F('runs', 'Requests per day', 50)],
      formula: 'Images are billed as input tokens here; real counts vary by provider and resolution, so edit tokens per image.',
      shape: function (p) { return { input: n(p.images) * n(p.imgTok) + n(p.pTok), output: n(p.aTok), calls: 1 }; }
    },
    {
      id: 'audio', name: 'Voice / transcript', run: 'one recording',
      fields: [F('minutes', 'Audio minutes', 10), F('tokPerMin', 'Tokens per minute (approx.)', 1500), F('aTok', 'Output (tokens)', 600), F('runs', 'Recordings per day', 5)],
      formula: 'Audio approximated as tokens per minute. Dedicated speech-to-text pricing is not modelled.',
      shape: function (p) { return { input: n(p.minutes) * n(p.tokPerMin), output: n(p.aTok), calls: 1 }; }
    },
    {
      id: 'custom', name: 'Custom', run: 'one run',
      fields: [F('inTok', 'Input tokens per run', 2000), F('outTok', 'Output tokens per run', 500), F('calls', 'API calls per run', 1), F('runs', 'Runs per day', 50)],
      formula: 'Straight tokens you enter.',
      shape: function (p) { return { input: n(p.inTok), output: n(p.outTok), calls: Math.max(1, n(p.calls)) }; }
    }
  ];

  function get(id) { for (var i = 0; i < LIST.length; i++) if (LIST[i].id === id) return LIST[i]; return LIST[0]; }
  function defaults(sc) { var o = {}; sc.fields.forEach(function (f) { o[f.id] = f.def; }); return o; }

  return { LIST: LIST, get: get, defaults: defaults };
}));
