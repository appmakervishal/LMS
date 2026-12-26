/* AI prompt builder for the Question Generator (admin app only). Needs qengine.js.
   The prompt works in any chat AI (ChatGPT, Gemini, Claude, ...). Nothing here calls an AI. */
var QPR = (function () {
  var R = {}, Q = QE;
  R.ROLES = {
    cbse: ['CBSE Board Examination Expert', 'You are a CBSE Board Examination expert who knows the latest CBSE question-paper design, marking style and competency-based question formats.'],
    teacher: ['Experienced School Teacher', 'You are an experienced school teacher who knows exactly what students of this class can and cannot do.'],
    setter: ['Senior Question Paper Setter', 'You are a senior question-paper setter who writes clear, unambiguous, fair questions with exactly one defensible answer.'],
    sme: ['Subject Matter Expert', 'You are a subject-matter expert who is precise about facts, definitions and terminology.'],
    cba: ['Competency-Based Assessment Expert', 'You are an expert in competency-based assessment who writes application-oriented questions with real-life context.'],
    hots: ['HOTS Question Designer', 'You design Higher Order Thinking Skills questions (analysis, evaluation, creation) suitable for school students.'],
    worksheet: ['Practice Worksheet Designer', 'You design practice worksheets that build understanding step by step, with helpful explanations.'],
    quiz: ['Competitive Quiz Designer', 'You design fast, engaging competition quiz questions with a single clear answer.'],
    general: ['General Assessment Specialist', 'You are a general assessment specialist.']
  };
  R.PROVIDERS = { chatgpt: 'ChatGPT', gemini: 'Google Gemini', claude: 'Claude', generic: 'Any AI' };
  R.STYLES = { full: 'Full prompt', compact: 'Compact prompt', strict: 'Strict syllabus', board: 'Board-examination style', competency: 'Competency-based', practice: 'Practice test' };
  R.COG = ['Recall', 'Understanding', 'Application', 'Analysis', 'Evaluation', 'Creation'];
  R.TYPE_NAME = { mcq: 'Single-choice MCQ', msq: 'Multiple-select MCQ', tf: 'True or False', short: 'Short answer', fib: 'Fill in the blanks', match: 'Match the following', order: 'Arrange in correct order', ar: 'Assertion and Reason', num: 'Numerical answer', case: 'Case-study (with linked questions)', passage: 'Passage-based (with linked questions)', image: 'Image-based' };
  R.TEMPLATES = [
    { k: 'weekly', name: 'Weekly test', total: 10, mins: 15, marks: 10, counts: { mcq: 6, tf: 2, short: 2 } },
    { k: 'unit', name: 'Unit test', total: 20, mins: 40, marks: 25, counts: { mcq: 10, msq: 2, tf: 2, fib: 2, short: 4 } },
    { k: 'monthly', name: 'Monthly test', total: 25, mins: 45, marks: 30, counts: { mcq: 12, msq: 2, tf: 3, fib: 3, short: 3, match: 1, ar: 1 } },
    { k: 'quarterly', name: 'Quarterly examination', total: 40, mins: 90, marks: 50, counts: { mcq: 16, msq: 3, tf: 3, fib: 4, short: 6, match: 2, order: 1, ar: 3, num: 2 } },
    { k: 'half', name: 'Half-yearly examination', total: 50, mins: 120, marks: 60, counts: { mcq: 20, msq: 4, tf: 4, fib: 4, short: 8, match: 2, order: 2, ar: 3, num: 3 } },
    { k: 'annual', name: 'Annual examination', total: 60, mins: 150, marks: 80, counts: { mcq: 24, msq: 4, tf: 4, fib: 6, short: 10, match: 2, order: 2, ar: 4, num: 4 } },
    { k: 'practice', name: 'Practice examination', total: 20, mins: 0, marks: 20, counts: { mcq: 10, msq: 2, tf: 3, fib: 3, short: 2 } },
    { k: 'revision', name: 'Revision test', total: 30, mins: 45, marks: 30, counts: { mcq: 14, msq: 3, tf: 3, fib: 4, short: 4, match: 1, order: 1 } },
    { k: 'comp', name: 'Competition quiz', total: 15, mins: 0, marks: 15, counts: { mcq: 11, tf: 4 } },
    { k: 'mock', name: 'Board-style mock examination', total: 40, mins: 90, marks: 40, counts: { mcq: 18, ar: 4, case: 2, short: 8, num: 2, fib: 3, match: 3 } }
  ];
  R.defaults = function () {
    return { roles: ['cbse'], provider: 'generic', style: 'full', cls: '', subject: '', year: '2026-27', board: 'CBSE', chapters: [], topics: [], subtopic: '', language: 'English', difficulty: 'mixed',
      source: { kind: 'syllabus', text: '', pages: '', refs: '' }, counts: { mcq: 10, tf: 2, short: 3 }, diff: { easy: 30, medium: 50, hard: 20, vhard: 0 }, diffMode: 'percent',
      marks: { total: 0, per: { mcq: 1, msq: 2, tf: 1, short: 2, fib: 1, match: 3, order: 2, ar: 1, num: 2, case: 4, passage: 4, image: 1 }, neg: 0, partial: false, pass: 0, mins: 30, sections: '' },
      cog: ['Recall', 'Understanding', 'Application'], flags: { competency: false, hots: false, real: false, concept: false, board: false },
      ans: { key: true, expl: 'short', scheme: false, alt: true, criteria: false, hints: false }, extra: '', title: '', custom: '' };
  };
  R.totalCount = function (c) { var n = 0; Object.keys(c.counts || {}).forEach(function (k) { n += Number(c.counts[k]) || 0; }); return n; };
  /* difficulty split -> counts that add up exactly to the total */
  R.diffCounts = function (c) {
    var total = R.totalCount(c), d = c.diff, out = {}, keys = Q.DIFFS;
    if (c.diffMode === 'count') { keys.forEach(function (k) { out[k] = Number(d[k]) || 0; }); return out; }
    var sum = 0; keys.forEach(function (k) { sum += Number(d[k]) || 0; });
    if (!sum) { out.easy = total; return out; }
    var used = 0, rem = [];
    keys.forEach(function (k) { var x = (Number(d[k]) || 0) * total / sum; out[k] = Math.floor(x); used += out[k]; rem.push([x - out[k], k]); });
    rem.sort(function (a, b) { return b[0] - a[0]; });
    for (var i = 0; used < total && i < rem.length; i++, used++) out[rem[i][1]]++;
    return out;
  };
  /* problems the teacher should fix before generating */
  R.check = function (c) {
    var p = [], total = R.totalCount(c), dc = R.diffCounts(c), ds = 0;
    if (!c.cls) p.push('Choose the class.'); if (!c.subject) p.push('Choose the subject.');
    if (!total) p.push('Choose how many questions of each type.');
    Q.DIFFS.forEach(function (k) { ds += dc[k] || 0; });
    if (ds !== total) p.push('The difficulty split adds up to ' + ds + ' but there are ' + total + ' questions.');
    if (c.diffMode === 'percent') { var s = 0; Q.DIFFS.forEach(function (k) { s += Number(c.diff[k]) || 0; }); if (s !== 100) p.push('Difficulty percentages add up to ' + s + '%, not 100%.'); }
    if (!(c.chapters || []).length && !(c.topics || []).length && !(c.source && S(c.source.text))) p.push('Name at least one chapter or topic, or paste study material.');
    if (c.source && /^(notes|pasted|chapter)$/.test(c.source.kind) && !S(c.source.text)) p.push('You chose study material as the source - paste the material in step 2.');
    return p;
  };
  function S(v) { return String(v == null ? '' : v).trim(); }
  function list(a) { return (a || []).filter(Boolean).join(', '); }
  R.marksTotal = function (c) {
    if (Number(c.marks.total) > 0) return Number(c.marks.total);
    var t = 0; Object.keys(c.counts).forEach(function (k) { t += (Number(c.counts[k]) || 0) * (Number(c.marks.per[k]) || 1); }); return t;
  };

  var EXAMPLE = {
    format_version: '1.0',
    quiz: { title: 'Sample Test', class: '10', subject: 'Science', chapters: ['Chemical Reactions'], duration_minutes: 30, total_marks: 10, language: 'English' },
    passages: [{ id: 'P1', title: 'Case study', text: 'Text of the passage or case study goes here.' }],
    sections: [{ title: 'Section A', questions: [
      { id: 'Q001', type: 'mcq', question: 'Which gas is released when zinc reacts with dilute HCl?', options: ['Oxygen', 'Hydrogen', 'Chlorine', 'Carbon dioxide'], correct_answer: ['Hydrogen'], marks: 1, negative_marks: 0, difficulty: 'easy', topic: 'Reactions of metals', explanation: 'Zinc displaces hydrogen from the acid.', hint: 'Think of the pop sound test.', support: 'direct' },
      { id: 'Q002', type: 'multiple_select', question: 'Select all exothermic processes.', options: ['Burning of coal', 'Photosynthesis', 'Respiration', 'Melting of ice'], correct_answer: ['Burning of coal', 'Respiration'], marks: 2, partial_marking: true, difficulty: 'medium', topic: 'Energy changes', explanation: '...' },
      { id: 'Q003', type: 'true_false', question: 'Rusting of iron is a chemical change.', correct_answer: ['True'], marks: 1, difficulty: 'easy', topic: 'Types of change', explanation: '...' },
      { id: 'Q004', type: 'short_answer', question: 'Name the product formed when quicklime reacts with water.', correct_answer: ['calcium hydroxide', 'slaked lime'], case_sensitive: false, marks: 1, difficulty: 'easy', topic: 'Reactions', explanation: '...' },
      { id: 'Q005', type: 'fill_blank', question: 'The chemical formula of water is ___ and of carbon dioxide is ___.', blanks: [['H2O'], ['CO2']], marks: 2, partial_marking: true, difficulty: 'easy', topic: 'Formulae', explanation: '...' },
      { id: 'Q006', type: 'match', question: 'Match the substance with its use.', pairs: [{ left: 'Baking soda', right: 'Antacid' }, { left: 'Bleaching powder', right: 'Disinfectant' }], marks: 2, difficulty: 'medium', topic: 'Acids, bases and salts', explanation: '...' },
      { id: 'Q007', type: 'order', question: 'Arrange the steps of the scientific method in order.', items: ['Observe', 'Hypothesise', 'Experiment', 'Conclude'], marks: 2, difficulty: 'medium', topic: 'Method', explanation: '...' },
      { id: 'Q008', type: 'assertion_reason', assertion: 'Iron nails turn brown in copper sulphate solution.', reason: 'Iron is more reactive than copper.', correct_answer: ['A'], marks: 1, difficulty: 'hard', topic: 'Displacement', explanation: 'A: both true and R explains A.' },
      { id: 'Q009', type: 'numerical', question: 'How many moles are there in 36 g of water? (molar mass 18 g/mol)', correct_answer: [2], tolerance: 0, decimals: 0, unit: 'mol', marks: 2, difficulty: 'medium', topic: 'Mole concept', explanation: '36 / 18 = 2' },
      { id: 'Q010', type: 'mcq', passage_id: 'P1', question: 'Based on the case study, what is the main idea?', options: ['A', 'B', 'C', 'D'], correct_answer: ['A'], marks: 1, difficulty: 'medium', topic: 'Comprehension', explanation: '...' }
    ] }]
  };
  R.exampleJson = function () { return JSON.stringify(EXAMPLE, null, 1); };

  R.build = function (c) {
    var total = R.totalCount(c), dc = R.diffCounts(c), L = [], style = c.style, compact = style === 'compact', strict = style === 'strict';
    var roles = (c.roles && c.roles.length ? c.roles : ['general']).map(function (k) { return (R.ROLES[k] || R.ROLES.general)[1]; }).join(' ');
    var prov = c.provider;
    function H(t) { L.push(''); L.push(t); }
    if (S(c.custom) && style === 'custom') return S(c.custom);
    L.push(roles);
    L.push('Task: create question paper content for ' + 'VELAMMAL VIDYALAYA, MANGADU (a CBSE school, affiliation no. 1931227) to be imported into the school\'s online exam system. A teacher will review every question before use.');
    H('ACADEMIC CONTEXT');
    L.push('- Class: ' + c.cls + '   Subject: ' + c.subject + '   Board/curriculum: ' + (c.board || 'CBSE') + '   Academic year: ' + (c.year || ''));
    if ((c.chapters || []).length) L.push('- Chapters: ' + list(c.chapters) + (c.chapters.length > 1 ? ' (cover every chapter listed)' : ''));
    if ((c.topics || []).length) L.push('- Topics: ' + list(c.topics));
    if (S(c.subtopic)) L.push('- Sub-topic: ' + c.subtopic);
    L.push('- Language of the questions: ' + (c.language || 'English') + ' (write the questions, options and explanations in this language)');
    L.push('- Overall difficulty: ' + (c.difficulty || 'mixed'));
    H('SOURCE MATERIAL');
    var sk = c.source && c.source.kind;
    var srcName = { syllabus: 'the official ' + (c.board || 'CBSE') + ' syllabus for this class and subject', ncert: 'the NCERT textbook for this class and subject', notes: 'the teacher notes pasted below', pasted: 'the study material pasted below', chapter: 'the chapter content pasted below', pdf: 'the document the teacher has attached or pasted', refs: 'the references listed below' }[sk] || 'the syllabus';
    L.push('- Use ' + srcName + ' as the source.');
    if (S(c.source && c.source.pages)) L.push('- Specific pages/sections: ' + c.source.pages);
    if (S(c.source && c.source.refs)) L.push('- References from the teacher: ' + c.source.refs);
    if (S(c.source && c.source.text)) { L.push('- PRIORITISE the material between the markers below over anything you remember:'); L.push('<<<MATERIAL'); L.push(S(c.source.text).slice(0, 12000)); L.push('MATERIAL>>>'); }
    if (strict || (S(c.source && c.source.text) && sk !== 'syllabus')) L.push('- Do NOT write questions on anything that is not in the supplied material/syllabus. If something is missing, do not invent it.');
    else L.push('- Do not invent textbook content, page numbers or syllabus details. If you are unsure whether something is in the syllabus, mark that question "support": "unsupported".');
    L.push('- For every question add "support": "direct" (stated in the source), "inference" (reasonable inference from the source) or "unsupported" (not in the source).');
    H('QUESTIONS REQUIRED: exactly ' + total);
    Object.keys(c.counts).forEach(function (k) { var n = Number(c.counts[k]) || 0; if (n) L.push('- ' + n + ' x ' + R.TYPE_NAME[k] + ' (' + (c.marks.per[k] || 1) + ' mark' + ((c.marks.per[k] || 1) === 1 ? '' : 's') + ' each)'); });
    L.push('- Difficulty split: ' + Q.DIFFS.filter(function (k) { return dc[k]; }).map(function (k) { return dc[k] + ' ' + Q.DIFF_LABEL[k].toLowerCase(); }).join(', '));
    L.push('- Total marks: ' + R.marksTotal(c) + '   Time: ' + (c.marks.mins ? c.marks.mins + ' minutes' : 'not timed') + (Number(c.marks.pass) ? '   Passing marks: ' + c.marks.pass : ''));
    if (Number(c.marks.neg)) L.push('- Negative marking: ' + c.marks.neg + ' mark(s) for each wrong single-choice answer (put it in "negative_marks").');
    if (c.marks.partial) L.push('- Partial marking is allowed for multiple-select, fill-in-the-blanks and match questions ("partial_marking": true).');
    if (S(c.marks.sections)) L.push('- Sections: ' + c.marks.sections);
    if (!compact) {
      H('COGNITIVE LEVELS AND STYLE');
      if ((c.cog || []).length) L.push('- Cover these levels: ' + list(c.cog) + '.');
      var fl = []; if (c.flags.competency || style === 'competency') fl.push('competency-based questions set in real situations'); if (c.flags.hots) fl.push('HOTS questions'); if (c.flags.real) fl.push('real-life application'); if (c.flags.concept) fl.push('conceptual questions'); if (c.flags.board || style === 'board') fl.push('board-examination style wording and weightage');
      if (fl.length) L.push('- Include: ' + fl.join('; ') + '.');
      if (style === 'practice') L.push('- This is a practice test: every question must have a helpful explanation and a hint.');
    }
    H('ANSWER AND EXPLANATION REQUIREMENTS');
    L.push(c.ans.key ? '- Give the correct answer for every question ("correct_answer").' : '- Give the correct answer for every question ("correct_answer") - it is required.');
    L.push(c.ans.expl === 'detailed' ? '- Add a detailed explanation ("explanation") for every question.' : c.ans.expl === 'short' ? '- Add a short one-or-two sentence explanation ("explanation") for every question.' : '- Explanations are not needed.');
    if (c.ans.hints) L.push('- Add a short "hint" that does not reveal the answer.');
    if (c.ans.alt) L.push('- For short-answer questions list every acceptable answer/spelling in "correct_answer".');
    if (c.ans.scheme) L.push('- For short answers add a "marking_scheme" text.');
    if (c.ans.criteria) L.push('- Add "evaluation_criteria" text for questions needing manual evaluation.');
    H('QUALITY RULES');
    ['Each question must test one clear idea and have one defensible correct answer (except multiple-select).', 'Do not repeat or rephrase the same question. Every question must be different.', 'Distractors must be plausible and similar in length; avoid "all of the above" and "none of the above".', 'Vary the position of the correct option.', 'Use age-appropriate language for Class ' + c.cls + '.', 'Do not use outside facts that cannot be verified. Do not make up data, names or quotations.'].forEach(function (x) { L.push('- ' + x); });
    if (S(c.extra)) { H('ADDITIONAL INSTRUCTIONS FROM THE TEACHER'); L.push(c.extra); }
    H('OUTPUT FORMAT (very important)');
    var wrapOpen = prov === 'claude' ? '<schema>' : '', wrapClose = prov === 'claude' ? '</schema>' : '';
    L.push('Reply with ONE valid JSON object and nothing else: no introduction, no closing remarks, ' + (prov === 'chatgpt' ? 'and do not put it in a code block. Write it as plain text.' : prov === 'gemini' ? 'no Markdown, no ``` fences.' : 'no Markdown fences.'));
    L.push('Use straight double quotes, escape any quote inside text, no trailing commas, no comments. If the answer is long, keep going until the JSON is complete.');
    L.push('Use format_version "1.0". Allowed "type" values: mcq, multiple_select, true_false, short_answer, fill_blank, match, order, assertion_reason, numerical; for passage-based and case-study questions use the normal question type (mcq, short_answer, ...) plus passage_id, with a matching entry in "passages" (id, title, text); add "image" only if a real https picture link was supplied.');
    L.push('correct_answer is always a list. For mcq / multiple_select it must contain the EXACT text of the correct option(s). For assertion_reason use "A", "B", "C" or "D" (A: both true and R explains A; B: both true, R does not explain A; C: A true, R false; D: A false, R true). Fill-in-the-blank text uses ___ for each blank and "blanks" lists the accepted answers for each blank.');
    L.push('Question ids: Q001, Q002, ... in order. "difficulty": easy | medium | hard | very_difficult. Put the ' + total + ' questions in "sections" (for example Section A = objective, Section B = short answer). The marks must add up to ' + R.marksTotal(c) + '.');
    if (!compact) { L.push(''); L.push(wrapOpen + 'Example of the exact structure (shortened):'); L.push(R.exampleJson()); L.push(wrapClose); }
    H('BEFORE YOU REPLY - CHECK');
    L.push('1) exactly ' + total + ' questions; 2) marks add up to ' + R.marksTotal(c) + '; 3) every correct_answer text matches an option exactly; 4) no duplicate questions; 5) the output is valid JSON.');
    return L.join('\n').replace(/\n{3,}/g, '\n\n');
  };

  /* ask the AI to repair a response that failed to import */
  R.repair = function (problems, raw, wanted) {
    var L = ['Your previous reply could not be imported completely. Please fix ONLY the problems below and send the COMPLETE corrected JSON again (all ' + (wanted || 'the') + ' questions, same structure, format_version "1.0"). Do not add commentary or Markdown fences. Do not change questions that are not mentioned. If you do not know a correct answer, say so in the "explanation" - do not guess.', '', 'PROBLEMS:'];
    problems.forEach(function (p) { L.push('- ' + p); });
    if (raw) { L.push(''); L.push('YOUR PREVIOUS REPLY (for reference):'); L.push(String(raw).slice(0, 14000)); }
    return L.join('\n');
  };
  /* ask an AI to review an existing set of questions; the answer is a list of suggestions (never applied automatically) */
  R.review = function (qs, checks, ctx) {
    var L = ['You are a careful school examiner. Review the questions below (Class ' + (ctx.cls || '') + ' ' + (ctx.subject || '') + ', ' + (ctx.board || 'CBSE') + ').', 'Checks to make: ' + checks.join(', ') + '.',
      'Reply with ONE valid JSON object, no Markdown fences: {"suggestions":[{"id":"Q001","field":"question|options|explanation|hint|difficulty|topic|marks","new":<new value>,"reason":"short reason"}]}',
      'Rules: only suggest a change when it clearly improves the question. You may NOT change correct answers, and for "options" you must keep the same number of options in the same order. If a question may be outside the syllabus or its answer looks wrong, describe it in "reason" using field "topic" with the same topic as now.', '', 'QUESTIONS:'];
    L.push(JSON.stringify(qs.map(function (q, i) { return QP.toAI(q, q.id || ('Q' + ('00' + (i + 1)).slice(-3))); }), null, 1));
    return L.join('\n');
  };
  return R;
})();
if (typeof module !== 'undefined' && module.exports) module.exports = QPR;
