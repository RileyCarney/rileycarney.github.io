/* ==========================================================================
   apps/testing/tests-data-mind.js
   12 mind & cognition tests:
   - 6 Psychological Screeners (educational, non-diagnostic self-assessments)
   - 6 Interactive Memory Tests (randomized pools & rounds per attempt)
   Every test includes a rich `studyGuide`.
   Zero external dependencies. UMD: window.TestingCatalogMind / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.TestingCatalogMind = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PSYCH_DISCLAIMER = 'Educational self-screener only — not a medical diagnosis, clinical evaluation, or substitute for professional care. If you are experiencing distress or thoughts of self-harm, call or text 988 (US/Canada) or contact your local emergency services or a licensed mental health professional.';

  const MIND_TESTS = Object.freeze([
    /* =====================================================================
       PSYCHOLOGICAL SCREENERS (6 educational self-assessments)
       ===================================================================== */
    {
      id: 'psych-depression-screen',
      area: 'psychology',
      kind: 'psychology',
      title: 'Depression & Mood Screener (PHQ-9–Style)',
      difficulty: 'Beginner',
      estimatedMinutes: 5,
      summary: '9-item educational reflection on depressive symptoms over the past two weeks.',
      tags: ['mood', 'depression', 'phq-9', 'self-check'],
      disclaimer: PSYCH_DISCLAIMER,
      studyGuide: {
        overview: 'Depressive episodes involve persistent low mood or loss of pleasure alongside changes in sleep, energy, appetite, concentration, and self-worth. Educational screeners track symptom frequency — only a clinician can diagnose a depressive disorder.',
        keyConcepts: [
          { term: 'Anhedonia', explanation: 'Markedly reduced interest or pleasure in activities that normally feel rewarding.' },
          { term: 'Two-Week Window', explanation: 'Standard clinical screening looks at persistent patterns over ≥14 days rather than a single bad afternoon.' },
          { term: 'Evidence-Based Care', explanation: 'CBT, behavioral activation, interpersonal therapy, lifestyle anchors, and medication (when prescribed) are proven treatments.' }
        ],
        workedExamples: [
          'Behavioral activation: scheduling one small achievable pleasant or meaningful task daily helps break inertia.',
          'Sleep & daylight: consistent wake times and morning light stabilize circadian mood regulation.'
        ],
        commonPitfalls: [
          'Confusing temporary grief or fatigue with a clinical diagnosis solely from a self-check score.',
          'Waiting until symptoms become severe before reaching out to supportive people or a professional.'
        ]
      },
      scale: [
        { value: 0, label: 'Not at all' },
        { value: 1, label: 'Several days' },
        { value: 2, label: 'More than half the days' },
        { value: 3, label: 'Nearly every day' }
      ],
      items: [
        { id: 'p1', text: 'Little interest or pleasure in doing things.' },
        { id: 'p2', text: 'Feeling down, depressed, or hopeless.' },
        { id: 'p3', text: 'Trouble falling or staying asleep, or sleeping too much.' },
        { id: 'p4', text: 'Feeling tired or having little energy.' },
        { id: 'p5', text: 'Poor appetite or overeating.' },
        { id: 'p6', text: 'Feeling bad about yourself, or that you have let yourself or others down.' },
        { id: 'p7', text: 'Trouble concentrating on things such as reading or watching media.' },
        { id: 'p8', text: 'Moving or speaking noticeably slowly, or being unusually fidgety or restless.' },
        { id: 'p9', text: 'Thoughts that you would be better off not here, or thoughts of hurting yourself. (If non-zero, please reach out to 988 or a professional.)' }
      ],
      bands: [
        { min: 0, max: 4, label: 'Minimal', summary: 'Few or no reported mood symptoms. Continue maintaining healthy sleep, social, and stress habits.' },
        { min: 5, max: 9, label: 'Mild', summary: 'Mild mood symptoms reported. Monitor how you feel over the next couple of weeks and prioritize rest and support.' },
        { min: 10, max: 14, label: 'Moderate', summary: 'Moderate symptoms reported. Consider speaking with a primary care provider or licensed therapist.' },
        { min: 15, max: 19, label: 'Moderately Severe', summary: 'Significant mood symptoms reported. Consulting a licensed mental health professional is strongly recommended.' },
        { min: 20, max: 27, label: 'Severe', summary: 'High symptom level reported. Please seek timely professional support. In the US/Canada you can call or text 988 anytime.' }
      ]
    },
    {
      id: 'psych-anxiety-screen',
      area: 'psychology',
      kind: 'psychology',
      title: 'Generalized Anxiety Screener (GAD-7–Style)',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      summary: '7-item educational reflection on worry, tension, and restlessness over the past two weeks.',
      tags: ['anxiety', 'worry', 'gad-7', 'self-check'],
      disclaimer: PSYCH_DISCLAIMER,
      studyGuide: {
        overview: 'Anxiety becomes burdensome when the brain\'s threat-detection system stays chronically activated, producing persistent worry, physical tension, and difficulty switching off.',
        keyConcepts: [
          { term: 'Worry Loop', explanation: 'Intrusive "what if" thoughts trigger reassurance-seeking or avoidance, which briefly relieves discomfort but reinforces anxiety long term.' },
          { term: 'Physiological Arousal', explanation: 'Elevated sympathetic activity causes muscle tension, racing heart, shallow breathing, and irritability.' },
          { term: 'Evidence-Based Care', explanation: 'CBT, gradual exposure, paced breathing, caffeine moderation, and professional guidance reduce chronic worry.' }
        ],
        workedExamples: [
          'Slow exhale breathing (e.g., 4s inhale, 6s exhale) engages the parasympathetic vagal brake.',
          'Scheduled "worry time" contains rumination to a brief notebook session rather than all evening.'
        ],
        commonPitfalls: [
          'Mistaking avoidance for long-term recovery (avoidance teaches the brain the trigger was dangerous).',
          'Overlooking medical or stimulant contributors such as poor sleep, thyroid issues, or excess caffeine.'
        ]
      },
      scale: [
        { value: 0, label: 'Not at all' },
        { value: 1, label: 'Several days' },
        { value: 2, label: 'More than half the days' },
        { value: 3, label: 'Nearly every day' }
      ],
      items: [
        { id: 'a1', text: 'Feeling nervous, anxious, or on edge.' },
        { id: 'a2', text: 'Not being able to stop or control worrying.' },
        { id: 'a3', text: 'Worrying too much about different things.' },
        { id: 'a4', text: 'Trouble relaxing.' },
        { id: 'a5', text: 'Being so restless that it is hard to sit still.' },
        { id: 'a6', text: 'Becoming easily annoyed or irritable.' },
        { id: 'a7', text: 'Feeling afraid, as if something awful might happen.' }
      ],
      bands: [
        { min: 0, max: 4, label: 'Minimal', summary: 'Low reported anxiety level. Keep up supportive routines such as exercise and regular wind-down time.' },
        { min: 5, max: 9, label: 'Mild', summary: 'Mild anxiety symptoms reported. Grounding exercises, breathing techniques, and sleep tracking may help.' },
        { min: 10, max: 14, label: 'Moderate', summary: 'Moderate anxiety symptoms reported. Consider discussing coping strategies or therapy with a professional.' },
        { min: 15, max: 21, label: 'Severe', summary: 'High anxiety symptoms reported. Professional evaluation and evidence-based support are strongly recommended.' }
      ]
    },
    {
      id: 'psych-adhd-screen',
      area: 'psychology',
      kind: 'psychology',
      title: 'Attention & Executive Function Screener (ADHD–Style)',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      summary: '8-item educational self-check covering focus, organization, time blindness, and restlessness.',
      tags: ['adhd', 'attention', 'executive-function'],
      disclaimer: PSYCH_DISCLAIMER,
      studyGuide: {
        overview: 'Executive function covers planning, working memory, task initiation, inhibition, and time perception. ADHD is a neurodevelopmental pattern — sleep debt, stress, and anxiety can also mimic similar friction.',
        keyConcepts: [
          { term: 'Task Initiation', explanation: 'Interest-driven attention makes boring or ambiguous multi-step tasks disproportionately hard to start.' },
          { term: 'Time Blindness', explanation: 'Difficulty sensing elapsed time leads to underestimating task durations and running late.' },
          { term: 'External Scaffolding', explanation: 'Timers, visible checklists, single-tab environments, and body doubling offload working memory.' }
        ],
        workedExamples: [
          'Two-minute start rule: commit only to opening the file and writing the first heading.',
          'Time-blocking with alarms externalizes "now vs. not now".'
        ],
        commonPitfalls: [
          'Treating a short self-screener as a diagnosis without evaluating developmental history and other causes.',
          'Relying purely on willpower instead of restructuring your physical and digital environment.'
        ]
      },
      scale: [
        { value: 0, label: 'Never' },
        { value: 1, label: 'Rarely' },
        { value: 2, label: 'Sometimes' },
        { value: 3, label: 'Often' },
        { value: 4, label: 'Very often' }
      ],
      items: [
        { id: 'd1', text: 'Difficulty wrapping up the final details of a project once the interesting parts are done.' },
        { id: 'd2', text: 'Difficulty getting things in order when a task requires organization.' },
        { id: 'd3', text: 'Forgetting appointments, obligations, or routine errands.' },
        { id: 'd4', text: 'Putting off or avoiding tasks that require sustained mental effort.' },
        { id: 'd5', text: 'Fidgeting or squirming with hands or feet when seated for a long time.' },
        { id: 'd6', text: 'Feeling overly active or compelled to do things, as if driven by a motor.' },
        { id: 'd7', text: 'Losing track of time or underestimating how long tasks will take.' },
        { id: 'd8', text: 'Being easily distracted by nearby noise, notifications, or unrelated thoughts.' }
      ],
      bands: [
        { min: 0, max: 8, label: 'Low Indicators', summary: 'Few executive-function challenges reported on this educational screener.' },
        { min: 9, max: 16, label: 'Mild Indicators', summary: 'Occasional attention or organization friction. Structured calendars and task chunking can help.' },
        { min: 17, max: 24, label: 'Moderate Indicators', summary: 'Noticeable attention and executive-function patterns. If these affect daily life, consider a formal assessment.' },
        { min: 25, max: 32, label: 'Elevated Indicators', summary: 'Frequent indicators reported. Only a licensed clinician can diagnose ADHD; consider discussing these results.' }
      ]
    },
    {
      id: 'psych-ocd-burnout-screen',
      area: 'psychology',
      kind: 'psychology',
      title: 'Obsessive-Compulsive & Burnout Screener',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      summary: '8-item educational self-check reflecting intrusive thoughts, checking habits, and chronic exhaustion.',
      tags: ['ocd', 'burnout', 'stress'],
      disclaimer: PSYCH_DISCLAIMER,
      studyGuide: {
        overview: 'OCD involves unwanted intrusive thoughts (obsessions) paired with repetitive behaviors or mental rituals (compulsions) aimed at reducing distress. Burnout reflects chronic unmanaged stress leading to exhaustion and cynicism.',
        keyConcepts: [
          { term: 'Obsession–Compulsion Cycle', explanation: 'Checking or neutralizing rituals bring temporary relief but reinforce the urge to check again.' },
          { term: 'ERP Therapy', explanation: 'Exposure and Response Prevention is the gold-standard evidence-based therapy for OCD.' },
          { term: 'Burnout Dimensions', explanation: 'Emotional exhaustion, detachment/cynicism, and reduced sense of personal efficacy.' }
        ],
        workedExamples: [
          'Delaying a non-safety re-check by 5 minutes helps build tolerance for uncertainty.',
          'Separating true rest (offline recovery) from passive scrolling lowers chronic depletion.'
        ],
        commonPitfalls: [
          'Assuming "being neat" equals OCD (clinical OCD causes significant distress or time loss).',
          'Trying to fight burnout solely by working harder instead of addressing workload and boundaries.'
        ]
      },
      scale: [
        { value: 0, label: 'Not at all' },
        { value: 1, label: 'A little' },
        { value: 2, label: 'Moderately' },
        { value: 3, label: 'A great deal' }
      ],
      items: [
        { id: 'o1', text: 'Experiencing unwanted, repetitive thoughts or images that are hard to dismiss.' },
        { id: 'o2', text: 'Checking doors, switches, messages, or work repeatedly even when you know they are fine.' },
        { id: 'o3', text: 'Feeling strong distress when items or routines are out of a specific order.' },
        { id: 'o4', text: 'Performing mental or physical rituals to reduce anxiety or prevent imagined bad outcomes.' },
        { id: 'o5', text: 'Feeling emotionally drained or depleted by work or ongoing responsibilities.' },
        { id: 'o6', text: 'Feeling detached, cynical, or unmotivated toward tasks you previously cared about.' },
        { id: 'o7', text: 'Having trouble feeling restored even after a weekend or time off.' },
        { id: 'o8', text: 'Noticing that rigid perfectionism or mental loops are reducing your daily effectiveness.' }
      ],
      bands: [
        { min: 0, max: 6, label: 'Minimal', summary: 'Few intrusive-loop or burnout indicators reported.' },
        { min: 7, max: 12, label: 'Mild', summary: 'Mild stress or checking tendencies. Regular recovery breaks and mindfulness can help.' },
        { min: 13, max: 18, label: 'Moderate', summary: 'Moderate indicators reported. Consider discussing workload boundaries or CBT/ERP options with a professional.' },
        { min: 19, max: 24, label: 'Elevated', summary: 'High symptom burden reported. Reaching out to a licensed mental health clinician is recommended.' }
      ]
    },
    {
      id: 'psych-sleep-insomnia-screen',
      area: 'psychology',
      kind: 'psychology',
      title: 'Sleep & Insomnia Screener (ISI–Style)',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      summary: '7-item educational self-check reflecting sleep onset, maintenance, daytime impact, and sleep worry.',
      tags: ['sleep', 'insomnia', 'isi', 'rest'],
      disclaimer: PSYCH_DISCLAIMER,
      studyGuide: {
        overview: 'Sleep consolidates memory, regulates emotion, and restores attention. Persistent insomnia involves both sleep disruption and conditioned frustration around bedtime.',
        keyConcepts: [
          { term: 'Sleep Drive & Circadian Clock', explanation: 'Homeostatic sleep pressure builds across waking hours; morning sunlight anchors circadian timing.' },
          { term: 'Stimulus Control', explanation: 'Associating the bed strictly with sleep (getting up briefly if awake and frustrated) retrains faster sleep onset.' },
          { term: 'CBT-I', explanation: 'Cognitive Behavioral Therapy for Insomnia is the first-line non-drug treatment for chronic insomnia.' }
        ],
        workedExamples: [
          'Keep wake-up time within a ±30 minute window even after a rough night.',
          'Avoid caffeine 8–10 hours before bedtime because its half-life spans ~5–6 hours.'
        ],
        commonPitfalls: [
          'Staying in bed watching the clock for hours, which conditions alertness in bed.',
          'Taking long late-afternoon naps that drain evening sleep pressure.'
        ]
      },
      scale: [
        { value: 0, label: 'None / Very satisfied' },
        { value: 1, label: 'Mild' },
        { value: 2, label: 'Moderate' },
        { value: 3, label: 'Severe' },
        { value: 4, label: 'Very severe' }
      ],
      items: [
        { id: 's1', text: 'Difficulty falling asleep at night.' },
        { id: 's2', text: 'Difficulty staying asleep through the night.' },
        { id: 's3', text: 'Waking up too early and being unable to fall back asleep.' },
        { id: 's4', text: 'Dissatisfaction with your current sleep pattern.' },
        { id: 's5', text: 'Sleep problems noticeably interfering with daytime energy, mood, or focus.' },
        { id: 's6', text: 'How noticeable you feel your sleep difficulties are in affecting quality of life.' },
        { id: 's7', text: 'Feeling worried or distressed about your sleep pattern.' }
      ],
      bands: [
        { min: 0, max: 7, label: 'No Significant Insomnia', summary: 'Sleep quality looks generally supportive. Keep consistent wake times and wind-down cues.' },
        { min: 8, max: 14, label: 'Subthreshold', summary: 'Mild sleep disruption reported. Review caffeine timing, evening light, and consistent wake times.' },
        { min: 15, max: 21, label: 'Moderate Clinical Range', summary: 'Moderate sleep difficulties reported. Consider consulting a clinician or exploring CBT-I.' },
        { min: 22, max: 28, label: 'Severe Clinical Range', summary: 'High insomnia burden reported. Speaking with a doctor or sleep specialist is strongly recommended.' }
      ]
    },
    {
      id: 'psych-trauma-stress-screen',
      area: 'psychology',
      kind: 'psychology',
      title: 'Post-Traumatic Stress & Hyperarousal Screener (PCL–Style)',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      summary: '8-item educational self-check reflecting intrusive reminders, avoidance, mood shifts, and hypervigilance.',
      tags: ['ptsd', 'trauma', 'stress', 'hyperarousal'],
      disclaimer: PSYCH_DISCLAIMER,
      studyGuide: {
        overview: 'After frightening or overwhelming events, the nervous system can stay stuck on high alert—producing intrusive reminders, avoidance of triggers, emotional numbness, and jumpiness.',
        keyConcepts: [
          { term: 'Four Symptom Clusters', explanation: 'Intrusion (flashbacks/nightmares), Avoidance, Negative mood/cognition shifts, and Hyperarousal/reactivity.' },
          { term: 'Window of Tolerance', explanation: 'Grounding strategies help return from hyperarousal (fight/flight) or hypoarousal (shutdown) into calm regulation.' },
          { term: 'Evidence-Based Care', explanation: 'Trauma-focused therapies like CPT, PE, and EMDR are well-studied treatments delivered by trained clinicians.' }
        ],
        workedExamples: [
          '5-4-3-2-1 grounding: name 5 things seen, 4 touched, 3 heard, 2 smelled, 1 tasted to anchor in the present.',
          'Slow paced breathing signals physical safety to the autonomic nervous system.'
        ],
        commonPitfalls: [
          'Assuming acute stress immediately after an event means permanent PTSD (time and safe support matter).',
          'Forcing yourself to revisit overwhelming memories alone without qualified support.'
        ]
      },
      scale: [
        { value: 0, label: 'Not at all' },
        { value: 1, label: 'A little bit' },
        { value: 2, label: 'Moderately' },
        { value: 3, label: 'Quite a bit' },
        { value: 4, label: 'Extremely' }
      ],
      items: [
        { id: 't1', text: 'Repeated, disturbing, and unwanted memories of a stressful past experience.' },
        { id: 't2', text: 'Disturbing dreams or nightmares connected to past stress.' },
        { id: 't3', text: 'Strong physical or emotional reactions when reminded of a stressful event.' },
        { id: 't4', text: 'Actively avoiding thoughts, places, conversations, or cues that bring up reminders.' },
        { id: 't5', text: 'Feeling distant, cut off, or emotionally numb around other people.' },
        { id: 't6', text: 'Feeling constantly "superalert", watchful, or on guard.' },
        { id: 't7', text: 'Feeling jumpy or easily startled.' },
        { id: 't8', text: 'Having strong negative beliefs about yourself, others, or the safety of the world.' }
      ],
      bands: [
        { min: 0, max: 8, label: 'Low Indicators', summary: 'Minimal trauma-stress indicators reported on this educational self-check.' },
        { min: 9, max: 16, label: 'Mild Indicators', summary: 'Some stress reactivity reported. Grounding practices and trusted social connection can be supportive.' },
        { min: 17, max: 24, label: 'Moderate Indicators', summary: 'Noticeable intrusion/hyperarousal indicators. Consider checking in with a trauma-informed therapist.' },
        { min: 25, max: 32, label: 'Elevated Indicators', summary: 'High symptom burden reported. Timely care from a licensed trauma-informed clinician is recommended. Call or text 988 anytime if in distress.' }
      ]
    },

    /* =====================================================================
       MEMORY TESTS (6 interactive randomized cognitive exercises)
       ===================================================================== */
    {
      id: 'mem-digit-span',
      area: 'memory',
      kind: 'memory',
      memoryMode: 'digit-span',
      title: 'Working Memory Digit Span',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      summary: 'Watch random sequences of 4 to 8 digits flash one at a time, then type them back in exact forward order.',
      tags: ['memory', 'working-memory', 'digits'],
      studyGuide: {
        overview: 'Forward digit span tests the phonological loop of working memory—holding a brief ordered string of numbers in active awareness.',
        keyConcepts: [
          { term: 'Chunking', explanation: 'Grouping 8 digits as two 4-digit clusters (e.g., 4829 · 7153) turns 8 items into 2 meaningful chunks.' },
          { term: 'Miller\'s Law', explanation: 'Unchunked working memory typically holds ~4 to 7 items for roughly 15–30 seconds without rehearsal.' },
          { term: 'Subvocal Rehearsal', explanation: 'Silently repeating digits refreshes the phonological trace before decay.' }
        ],
        workedExamples: [
          'For 739154: mentally hear "739 — 154" like a phone number prefix and suffix.',
          'Keep eyes fixed on the center box to minimize attentional blink between digits.'
        ],
        commonPitfalls: [
          'Switching attention momentarily during a flash and losing the entire positional offset.',
          'Skipping chunking when lengths jump to 7–8 digits.'
        ]
      },
      config: {
        lengths: [4, 5, 6, 7, 8],
        displayMs: 750,
        gapMs: 250
      }
    },
    {
      id: 'mem-reverse-digit-span',
      area: 'memory',
      kind: 'memory',
      memoryMode: 'reverse-digit-span',
      title: 'Reverse Digit Span',
      difficulty: 'Intermediate',
      estimatedMinutes: 4,
      summary: 'Watch random sequences of 3 to 7 digits flash forward, then type them back in exact REVERSE order.',
      tags: ['memory', 'executive', 'reverse-span'],
      studyGuide: {
        overview: 'Backward digit span adds executive manipulation on top of storage: you must preserve the sequence AND mentally invert it before outputting.',
        keyConcepts: [
          { term: 'Central Executive', explanation: 'Coordinating storage plus transformation taxes prefrontal working memory more heavily than simple forward recall.' },
          { term: 'Typical Span Difference', explanation: 'Healthy adults usually score 1–2 digits lower backward than forward.' },
          { term: 'Visualization Strategy', explanation: 'Placing digits on a mental whiteboard left-to-right lets you read them off right-to-left.' }
        ],
        workedExamples: [
          'If shown 4 → 9 → 2 → 7, read backward from the last digit: enter 7294.',
          'For longer strings, anchor the first two and last two digits immediately.'
        ],
        commonPitfalls: [
          'Typing the digits in forward order by habit after watching the sequence.',
          'Swapping two middle digits while reversing mentally.'
        ]
      },
      config: {
        lengths: [3, 4, 5, 6, 7],
        displayMs: 800,
        gapMs: 260
      }
    },
    {
      id: 'mem-pattern-grid',
      area: 'memory',
      kind: 'memory',
      memoryMode: 'pattern-grid',
      title: 'Spatial Pattern Matrix',
      difficulty: 'Intermediate',
      estimatedMinutes: 4,
      summary: 'Memorize random highlighted tiles on a 4×4 grid across 5 rounds (3 to 7 tiles) and click them back.',
      tags: ['memory', 'spatial', 'matrix'],
      studyGuide: {
        overview: 'The spatial matrix engages the visuospatial sketchpad—retaining relative locations and shapes across a 2D coordinate grid.',
        keyConcepts: [
          { term: 'Shape Grouping', explanation: 'Seeing 5 scattered squares as an "L-shape plus one corner" collapses 5 coordinates into 1 visual object.' },
          { term: 'Dual Coding', explanation: 'Pairing a visual mental snapshot with a quick verbal label ("top row pair, bottom right") boosts accuracy.' },
          { term: 'Negative Space', explanation: 'When 7 tiles light up, noticing empty rows/columns can reduce memory load.' }
        ],
        workedExamples: [
          'Group tiles by quadrants (top-left, top-right, bottom-left, bottom-right).',
          'Scan row-by-row left to right if the pattern lacks an obvious silhouette.'
        ],
        commonPitfalls: [
          'Guessing extra tiles when unsure (extra wrong clicks subtract 4% each).',
          'Mirroring the pattern horizontally or vertically after the grid clears.'
        ]
      },
      config: {
        gridSize: 4,
        counts: [3, 4, 5, 6, 7],
        showMs: 1400
      }
    },
    {
      id: 'mem-word-recall',
      area: 'memory',
      kind: 'memory',
      memoryMode: 'word-recall',
      title: 'Verbal Short-Term Word Recall',
      difficulty: 'Intermediate',
      estimatedMinutes: 5,
      summary: 'Study 10 random words from a 32-word pool, then identify them inside a shuffled 12-word recognition test plus optional free recall.',
      tags: ['memory', 'verbal', 'recall'],
      studyGuide: {
        overview: 'Episodic verbal recall distinguishes true recognition ("hits") from false memories ("false alarms"). Meaningful associations dramatically outperform rote repetition.',
        keyConcepts: [
          { term: 'Elaborative Encoding', explanation: 'Weaving words into a vivid story or mental scene builds multiple retrieval cues.' },
          { term: 'Signal Detection', explanation: 'Accuracy rewards true hits while penalizing false alarms to measure real memory discrimination.' },
          { term: 'Serial Position Effect', explanation: 'First items (primacy) and last items (recency) are remembered best; middle items need extra focus.' }
        ],
        workedExamples: [
          'Method of Loci: mentally place each word in a familiar room along a walk through your home.',
          'Story chain: "An anchor lantern floated over a maple canyon while a violin played..."'
        ],
        commonPitfalls: [
          'Checking words purely because they sound similar or belong to the same category (false alarms).',
          'Spending all study time on the first 3 words and neglecting the middle.'
        ]
      },
      config: {
        studySeconds: 20,
        studyCount: 10,
        recognitionTargets: 9,
        recognitionDistractors: 3,
        wordPool: [
          'anchor', 'compass', 'lantern', 'maple', 'quartz', 'harbor', 'meadow', 'violin',
          'cobalt', 'canyon', 'bridge', 'marble', 'velvet', 'cedar', 'beacon', 'glacier',
          'falcon', 'orbit', 'amber', 'saffron', 'prism', 'copper', 'summit', 'willow',
          'river', 'granite', 'canvas', 'nectar', 'thistle', 'spruce', 'pebble', 'cipher'
        ]
      }
    },
    {
      id: 'mem-pair-match',
      area: 'memory',
      kind: 'memory',
      memoryMode: 'pair-match',
      title: 'Visual-Spatial Pair Concentration',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      summary: 'Match 8 randomly sampled symbol pairs shuffled across a 4×4 board using as few moves as possible.',
      tags: ['memory', 'visual', 'concentration'],
      studyGuide: {
        overview: 'Concentration (pair matching) combines associative memory ("symbol X is at row 2, col 3") with systematic search to minimize wasted flips.',
        keyConcepts: [
          { term: 'Associative Binding', explanation: 'Linking what (symbol) with where (grid coordinate) reduces redundant re-peeks.' },
          { term: 'Systematic Sweeping', explanation: 'Flipping unseen cards in order before revisiting pairs maximizes information per move.' },
          { term: 'Efficiency Metric', explanation: 'Perfect memory with lucky pairing finishes in 8 moves; every extra move lowers efficiency by 4%.' }
        ],
        workedExamples: [
          'Name coordinates mentally as "R1C2 Sun", "R3C4 Bolt" when revealed.',
          'Whenever your first card matches a previously seen card, immediately claim the pair.'
        ],
        commonPitfalls: [
          'Clicking random cards out of order and forgetting which corner held a symbol.',
          'Panicking after a mismatch instead of silently storing both cards\' positions.'
        ]
      },
      config: {
        optimalMoves: 8,
        pairCount: 8,
        symbolPool: [
          { id: 'sun', symbol: '☀', label: 'Sun' },
          { id: 'moon', symbol: '☾', label: 'Moon' },
          { id: 'star', symbol: '★', label: 'Star' },
          { id: 'bolt', symbol: '⚡', label: 'Bolt' },
          { id: 'club', symbol: '♣', label: 'Club' },
          { id: 'diamond', symbol: '◆', label: 'Diamond' },
          { id: 'heart', symbol: '♥', label: 'Heart' },
          { id: 'note', symbol: '♪', label: 'Note' },
          { id: 'spade', symbol: '♠', label: 'Spade' },
          { id: 'anchor', symbol: '⚓', label: 'Anchor' },
          { id: 'crown', symbol: '♛', label: 'Crown' },
          { id: 'snow', symbol: '❄', label: 'Snowflake' },
          { id: 'flame', symbol: '♨', label: 'Steam' },
          { id: 'clover', symbol: '✿', label: 'Flower' },
          { id: 'tri', symbol: '▲', label: 'Triangle' },
          { id: 'circle', symbol: '●', label: 'Circle' }
        ]
      }
    },
    {
      id: 'mem-sequence-order',
      area: 'memory',
      kind: 'memory',
      memoryMode: 'sequence-order',
      title: 'Serial Order Recall',
      difficulty: 'Advanced',
      estimatedMinutes: 5,
      summary: 'Watch random conceptual items appear one by one across 5 rounds (4–7 items), then click them back in exact presentation order.',
      tags: ['memory', 'serial-order', 'sequencing'],
      studyGuide: {
        overview: 'Serial order recall requires preserving BOTH item identity AND exact temporal position—crucial for following multi-step instructions, music, and code execution traces.',
        keyConcepts: [
          { term: 'Temporal Chaining', explanation: 'Link item 1 → item 2 → item 3 with brief causal mental imagery so each cue triggers the next.' },
          { term: 'Transposition Errors', explanation: 'Recalling the right items in swapped order is the most common error in serial memory.' },
          { term: 'Rehearsal Pace', explanation: 'Whispering or mentally stepping through the whole chain up to the newest item keeps order locked.' }
        ],
        workedExamples: [
          'For Key → Lamp → Cloud → Boat: imagine unlocking a Lamp that floats to a Cloud shaped like a Boat.',
          'Check position counts (1, 2, 3, 4...) as you reconstruct the sequence.'
        ],
        commonPitfalls: [
          'Focusing only on individual words without linking transitions between consecutive items.',
          'Rushing the clicks and transposing adjacent middle elements.'
        ]
      },
      config: {
        lengths: [4, 4, 5, 6, 7],
        displayMs: 900,
        gapMs: 250,
        itemPool: [
          'Key', 'Lamp', 'Cloud', 'Boat', 'Drum', 'Leaf', 'Bell', 'Ring', 'Book', 'Coin',
          'Gate', 'Star', 'Mask', 'Fork', 'Gear', 'Wave', 'Feather', 'Bridge', 'Clock', 'Compass'
        ]
      }
    }
  ]);

  return Object.freeze({ PSYCH_DISCLAIMER, MIND_TESTS });
});
