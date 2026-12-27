/* ==========================================================================
   apps/testing/tests-data.js
   Built-in catalog of 20 client-side tests across 5 areas:
   - Mathematics (4 knowledge tests, 6 questions each)
   - AI (4 knowledge tests, 6 questions each)
   - IT Concepts (4 knowledge tests, 6 questions each)
   - Psychological Screeners (4 educational self-assessments)
   - Memory Tests (4 interactive cognitive memory exercises)
   Zero external dependencies. UMD: window.TestingCatalog / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.TestingCatalog = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const AREA_IDS = Object.freeze(['mathematics', 'ai', 'it', 'psychology', 'memory']);

  const AREAS = Object.freeze({
    mathematics: {
      id: 'mathematics',
      name: 'Mathematics',
      shortName: 'Math',
      kind: 'knowledge',
      accentVar: '--test-mathematics',
      description: 'Algebra, linear systems, calculus, probability, statistics, and discrete logic.'
    },
    ai: {
      id: 'ai',
      name: 'Artificial Intelligence',
      shortName: 'AI',
      kind: 'knowledge',
      accentVar: '--test-ai',
      description: 'Machine learning fundamentals, neural networks, transformers, LLMs, RAG, agents, and safety.'
    },
    it: {
      id: 'it',
      name: 'IT Concepts',
      shortName: 'IT',
      kind: 'knowledge',
      accentVar: '--test-it',
      description: 'Networking, TCP/IP, DNS, operating systems, Linux, cybersecurity, IAM, cloud, and DevOps.'
    },
    psychology: {
      id: 'psychology',
      name: 'Psychological Screeners',
      shortName: 'Psychology',
      kind: 'psychology',
      accentVar: '--test-psychology',
      description: 'Educational, non-diagnostic self-assessments covering mood, anxiety, attention, and OCD/burnout patterns.'
    },
    memory: {
      id: 'memory',
      name: 'Memory Tests',
      shortName: 'Memory',
      kind: 'memory',
      accentVar: '--test-memory',
      description: 'Interactive working memory, spatial matrix, verbal word recall, and pair-matching exercises.'
    }
  });

  const PSYCH_DISCLAIMER = 'Educational self-screener only — not a medical diagnosis, clinical evaluation, or substitute for professional care. If you are experiencing distress or thoughts of self-harm, call or text 988 (US/Canada) or contact your local emergency services or a licensed mental health professional.';

  const TESTS = Object.freeze([
    /* =====================================================================
       MATHEMATICS (4 tests x 6 questions)
       ===================================================================== */
    {
      id: 'math-algebra-linear',
      area: 'mathematics',
      kind: 'knowledge',
      title: 'Algebra & Linear Systems',
      difficulty: 'Beginner',
      estimatedMinutes: 8,
      summary: 'Solve linear equations, systems, determinants, dot products, and eigenvalues.',
      tags: ['algebra', 'matrices', 'vectors'],
      questions: [
        {
          id: 'q1',
          type: 'input',
          prompt: 'Solve for x: 3x - 7 = 20',
          numericAnswer: 9,
          tolerance: 0.001,
          explanation: 'Adding 7 to both sides gives 3x = 27, so x = 9.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What is the determinant of the 2x2 matrix [[4, 2], [1, 3]]?',
          options: ['10', '14', '6', '12'],
          correctIndex: 0,
          explanation: 'det([[a, b], [c, d]]) = ad - bc = (4)(3) - (2)(1) = 12 - 2 = 10.'
        },
        {
          id: 'q3',
          type: 'input',
          prompt: 'Compute the dot product of vectors u = (2, -3, 4) and v = (5, 1, 2).',
          numericAnswer: 15,
          tolerance: 0.001,
          explanation: 'u · v = (2)(5) + (-3)(1) + (4)(2) = 10 - 3 + 8 = 15.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'For the linear system x + y = 10 and x - y = 4, what is the solution (x, y)?',
          options: ['(7, 3)', '(6, 4)', '(8, 2)', '(5, 5)'],
          correctIndex: 0,
          explanation: 'Adding the equations yields 2x = 14 so x = 7, and substituting back gives y = 3.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'A square matrix A is invertible if and only if:',
          options: [
            'Its determinant is non-zero',
            'All of its diagonal entries are 1',
            'It is symmetric',
            'Its trace is positive'
          ],
          correctIndex: 0,
          explanation: 'A square matrix over a field is nonsingular (invertible) iff det(A) ≠ 0.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What are the eigenvalues of the diagonal matrix diag(5, -2)?',
          options: ['5 and -2', '3 and -10', '25 and 4', '1 and 0'],
          correctIndex: 0,
          explanation: 'The eigenvalues of any diagonal (or triangular) matrix are its diagonal entries.'
        }
      ]
    },
    {
      id: 'math-calculus-optimization',
      area: 'mathematics',
      kind: 'knowledge',
      title: 'Calculus & Optimization',
      difficulty: 'Intermediate',
      estimatedMinutes: 10,
      summary: 'Derivatives, chain rule, integrals, gradients, and convexity fundamentals.',
      tags: ['calculus', 'derivatives', 'gradients'],
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'What is the derivative of f(x) = 4x^3 - 6x + 9?',
          options: ['12x^2 - 6', '12x^2 + 9', '4x^2 - 6', '12x^3 - 6'],
          correctIndex: 0,
          explanation: 'Applying the power rule term by term gives f\'(x) = 12x^2 - 6.'
        },
        {
          id: 'q2',
          type: 'input',
          prompt: 'Evaluate the definite integral of 2x dx from x = 0 to x = 4.',
          numericAnswer: 16,
          tolerance: 0.001,
          explanation: 'An antiderivative of 2x is x^2. Evaluated from 0 to 4: 4^2 - 0^2 = 16.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Which direction does the gradient vector ∇f(x) point?',
          options: [
            'Direction of steepest ascent',
            'Direction of steepest descent',
            'Tangent to the level curve',
            'Always toward the origin'
          ],
          correctIndex: 0,
          explanation: 'The gradient points in the direction of greatest rate of increase of f.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'By the chain rule, what is d/dx [sin(3x)]?',
          options: ['3cos(3x)', 'cos(3x)', '-3cos(3x)', '3sin(3x)'],
          correctIndex: 0,
          explanation: 'Derivative of sin(u) is cos(u) multiplied by u\' = 3, giving 3cos(3x).'
        },
        {
          id: 'q5',
          type: 'input',
          prompt: 'At what value of x does f(x) = x^2 - 8x + 20 attain its global minimum?',
          numericAnswer: 4,
          tolerance: 0.001,
          explanation: 'Setting f\'(x) = 2x - 8 = 0 gives x = 4, and f\'\'(x) = 2 > 0 confirms a minimum.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'For a twice-differentiable convex function f on ℝ^n, its local minimum is always:',
          options: [
            'A global minimum',
            'At the boundary only',
            'Strictly unique even if flat',
            'A saddle point'
          ],
          correctIndex: 0,
          explanation: 'Every local minimum of a convex function is also a global minimum (though not necessarily unique if the function is flat).'
        }
      ]
    },
    {
      id: 'math-probability-stats',
      area: 'mathematics',
      kind: 'knowledge',
      title: 'Probability & Statistics',
      difficulty: 'Intermediate',
      estimatedMinutes: 10,
      summary: 'Conditional probability, Bayes rule, expectation, variance, and distributions.',
      tags: ['probability', 'statistics', 'bayes'],
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'If two fair 6-sided dice are rolled, what is the probability their sum is 7?',
          options: ['1/6', '1/12', '5/36', '7/36'],
          correctIndex: 0,
          explanation: 'There are 6 favorable outcomes out of 36: (1,6),(2,5),(3,4),(4,3),(5,2),(6,1), so 6/36 = 1/6.'
        },
        {
          id: 'q2',
          type: 'input',
          prompt: 'What is the expected value E[X] of a fair 6-sided die roll?',
          numericAnswer: 3.5,
          tolerance: 0.01,
          explanation: 'E[X] = (1+2+3+4+5+6)/6 = 21/6 = 3.5.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Bayes\' theorem expresses P(A|B) as:',
          options: [
            'P(B|A) · P(A) / P(B)',
            'P(A) · P(B) / P(B|A)',
            'P(A ∪ B) - P(B)',
            'P(B|A) + P(A) - P(B)'
          ],
          correctIndex: 0,
          explanation: 'Bayes\' theorem states P(A|B) = P(B|A)P(A) / P(B) for P(B) > 0.'
        },
        {
          id: 'q4',
          type: 'input',
          prompt: 'For the dataset [2, 4, 4, 4, 5, 5, 7, 9], what is the population mean?',
          numericAnswer: 5,
          tolerance: 0.001,
          explanation: 'Sum = 2+4+4+4+5+5+7+9 = 40; dividing by 8 gives a mean of 5.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'If X and Y are independent random variables, what is Var(X + Y)?',
          options: [
            'Var(X) + Var(Y)',
            'Var(X) · Var(Y)',
            'sqrt(Var(X) + Var(Y))',
            'Var(X) - Var(Y)'
          ],
          correctIndex: 0,
          explanation: 'When X and Y are independent, Cov(X, Y) = 0, so Var(X + Y) = Var(X) + Var(Y).'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'Roughly what percentage of values in a normal distribution fall within ±1 standard deviation of the mean?',
          options: ['68%', '95%', '50%', '99.7%'],
          correctIndex: 0,
          explanation: 'By the empirical rule (68-95-99.7), about 68% lie within ±1σ, 95% within ±2σ, and 99.7% within ±3σ.'
        }
      ]
    },
    {
      id: 'math-discrete-logic',
      area: 'mathematics',
      kind: 'knowledge',
      title: 'Discrete Math & Logic',
      difficulty: 'Advanced',
      estimatedMinutes: 12,
      summary: 'Propositional logic, combinatorics, graph theory, modular arithmetic, and proof techniques.',
      tags: ['discrete', 'logic', 'combinatorics', 'graphs'],
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'By De Morgan\'s law, ¬(P ∧ Q) is logically equivalent to:',
          options: ['¬P ∨ ¬Q', '¬P ∧ ¬Q', 'P ∨ ¬Q', '¬(P ∨ Q)'],
          correctIndex: 0,
          explanation: 'The negation of a conjunction is the disjunction of the negations: ¬(P ∧ Q) ≡ ¬P ∨ ¬Q.'
        },
        {
          id: 'q2',
          type: 'input',
          prompt: 'How many subsets does a set with 5 elements have?',
          numericAnswer: 32,
          tolerance: 0.001,
          explanation: 'A set with n elements has 2^n subsets, so 2^5 = 32.'
        },
        {
          id: 'q3',
          type: 'input',
          prompt: 'Compute the binomial coefficient C(6, 2) ("6 choose 2").',
          numericAnswer: 15,
          tolerance: 0.001,
          explanation: 'C(6, 2) = 6! / (2! · 4!) = (6 · 5) / 2 = 15.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'How many edges does a tree with n vertices always have?',
          options: ['n - 1', 'n', 'n(n - 1) / 2', '2n'],
          correctIndex: 0,
          explanation: 'Any connected acyclic graph (tree) on n ≥ 1 vertices has exactly n - 1 edges.'
        },
        {
          id: 'q5',
          type: 'input',
          prompt: 'What is (17 + 28) mod 12?',
          numericAnswer: 9,
          tolerance: 0.001,
          explanation: '17 + 28 = 45, and 45 = 3 · 12 + 9, so 45 mod 12 = 9.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'Which statement is the contrapositive of "If P, then Q"?',
          options: [
            'If not Q, then not P',
            'If Q, then P',
            'If not P, then not Q',
            'P and not Q'
          ],
          correctIndex: 0,
          explanation: 'The contrapositive (¬Q → ¬P) is always logically equivalent to the original implication (P → Q).'
        }
      ]
    },

    /* =====================================================================
       ARTIFICIAL INTELLIGENCE (4 tests x 6 questions)
       ===================================================================== */
    {
      id: 'ai-ml-fundamentals',
      area: 'ai',
      kind: 'knowledge',
      title: 'Machine Learning Fundamentals',
      difficulty: 'Beginner',
      estimatedMinutes: 8,
      summary: 'Supervised vs. unsupervised learning, overfitting, bias-variance, metrics, and regularization.',
      tags: ['ml', 'evaluation', 'regularization'],
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'A model gets 99% accuracy on the training set but 62% on unseen validation data. This is:',
          options: ['Overfitting', 'Underfitting', 'Data augmentation', 'Gradient clipping'],
          correctIndex: 0,
          explanation: 'High training performance paired with poor generalization indicates overfitting (high variance).'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'Which algorithm is an example of unsupervised learning?',
          options: ['k-means clustering', 'Logistic regression', 'Random forest classifier', 'Support vector classifier'],
          correctIndex: 0,
          explanation: 'k-means groups unlabeled data points into clusters without target labels.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Precision is defined as:',
          options: ['TP / (TP + FP)', 'TP / (TP + FN)', '(TP + TN) / Total', 'TN / (TN + FP)'],
          correctIndex: 0,
          explanation: 'Precision measures the fraction of predicted positives that are actually positive: TP / (TP + FP).'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'What is the main effect of L1 (Lasso) regularization compared to L2 (Ridge)?',
          options: [
            'Drives some feature weights to exactly zero (sparsity)',
            'Doubles the number of layers automatically',
            'Always prevents all training error',
            'Removes the need for a loss function'
          ],
          correctIndex: 0,
          explanation: 'The L1 penalty produces sparse solutions where less useful feature weights shrink to exactly zero.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'Why is a separate hold-out test set kept untouched during hyperparameter tuning?',
          options: [
            'To obtain an unbiased estimate of generalization performance',
            'To make gradient descent run faster',
            'To avoid using validation loss',
            'To increase training set size'
          ],
          correctIndex: 0,
          explanation: 'Tuning on the test set leaks information and makes the final score overly optimistic.'
        },
        {
          id: 'q6',
          type: 'input',
          prompt: 'If a binary classifier has Precision = 0.8 and Recall = 0.8, what is its F1 score?',
          numericAnswer: 0.8,
          tolerance: 0.001,
          explanation: 'F1 = 2 · (P · R) / (P + R) = 2 · (0.64) / 1.6 = 0.8.'
        }
      ]
    },
    {
      id: 'ai-neural-transformers',
      area: 'ai',
      kind: 'knowledge',
      title: 'Neural Networks & Transformers',
      difficulty: 'Intermediate',
      estimatedMinutes: 10,
      summary: 'Backpropagation, activations, attention scaling, normalization, and residual connections.',
      tags: ['deep-learning', 'transformers', 'attention'],
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'In scaled dot-product attention, why is QK^T divided by sqrt(d_k)?',
          options: [
            'To keep dot-product magnitudes from pushing softmax into tiny-gradient saturation',
            'To reduce parameter count by half',
            'To enforce causal masking automatically',
            'To convert logits into integers'
          ],
          correctIndex: 0,
          explanation: 'Scaling by 1/sqrt(d_k) keeps variance roughly constant so softmax gradients do not vanish.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What is the primary role of residual (skip) connections in deep networks?',
          options: [
            'Improve gradient flow and simplify training very deep layers',
            'Eliminate the need for nonlinear activations',
            'Shrink sequence length',
            'Replace tokenization'
          ],
          correctIndex: 0,
          explanation: 'Skip connections create direct pathways for gradients, mitigating vanishing gradients and degradation.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Which activation function outputs max(0, x)?',
          options: ['ReLU', 'Sigmoid', 'Tanh', 'Softmax'],
          correctIndex: 0,
          explanation: 'Rectified Linear Unit (ReLU) is defined as ReLU(x) = max(0, x).'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Why do vanilla transformers require positional encodings or RoPE?',
          options: [
            'Self-attention is permutation-invariant without positional information',
            'Token embeddings cannot represent numbers',
            'LayerNorm deletes word order',
            'Feed-forward layers only work on sorted arrays'
          ],
          correctIndex: 0,
          explanation: 'Without positional signals, self-attention treats the input sequence as an unordered set.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'What is the time and memory complexity of standard full self-attention with respect to sequence length n?',
          options: ['O(n^2)', 'O(n)', 'O(log n)', 'O(n^3)'],
          correctIndex: 0,
          explanation: 'Computing the full n×n attention score matrix scales quadratically with sequence length n.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'In decoder-only language models, what does a causal attention mask prevent?',
          options: [
            'Attending to future tokens during prediction',
            'Attending to the immediately preceding token',
            'Using multi-head projections',
            'Applying weight decay'
          ],
          correctIndex: 0,
          explanation: 'Causal masking zeroes out attention weights for positions j > i so autoregression stays valid.'
        }
      ]
    },
    {
      id: 'ai-llm-agents-rag',
      area: 'ai',
      kind: 'knowledge',
      title: 'LLMs, RAG & Agentic Systems',
      difficulty: 'Intermediate',
      estimatedMinutes: 10,
      summary: 'Tokenization, sampling temperature, retrieval-augmented generation, embeddings, and tool-use loops.',
      tags: ['llm', 'rag', 'agents', 'embeddings'],
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'What is the primary purpose of Retrieval-Augmented Generation (RAG)?',
          options: [
            'Ground model outputs in external, up-to-date retrieved context',
            'Eliminate the need for prompts',
            'Guarantee zero latency inference',
            'Replace the transformer decoder with a SQL database'
          ],
          correctIndex: 0,
          explanation: 'RAG fetches relevant documents at query time so the LLM can answer with grounded, current evidence.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What happens as you lower an LLM\'s decoding temperature toward 0?',
          options: [
            'Sampling becomes sharper and more deterministic (approaching greedy decoding)',
            'Outputs become maximally random and diverse',
            'The context window shrinks',
            'Embeddings become orthogonal'
          ],
          correctIndex: 0,
          explanation: 'Lower temperature concentrates probability mass on the highest-logit tokens.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Which similarity metric is most commonly used to compare normalized text embeddings?',
          options: ['Cosine similarity', 'Edit distance', 'Hamming parity', 'Cross-entropy'],
          correctIndex: 0,
          explanation: 'Cosine similarity measures the angle between embedding vectors, capturing semantic direction.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'In an AI agent loop with tool calling, who actually executes the requested tool function?',
          options: [
            'The host runtime / orchestrator application',
            'The token embedding matrix',
            'The softmax layer directly',
            'The vector index automatically'
          ],
          correctIndex: 0,
          explanation: 'The LLM emits a structured tool call request; the host runtime validates, executes it, and returns the result.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'Why is chunking with overlap commonly used when indexing long documents for RAG?',
          options: [
            'To preserve context that spans chunk boundaries',
            'To encrypt sensitive paragraphs',
            'To double vector dimension size',
            'To avoid storing metadata'
          ],
          correctIndex: 0,
          explanation: 'Small overlaps reduce the chance that key facts or sentences get split awkwardly across two chunks.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What technique improves retrieval relevance by re-scoring the top-k vector hits with a cross-encoder?',
          options: ['Reranking', 'Quantization', 'Pruning', 'Distillation'],
          correctIndex: 0,
          explanation: 'A reranker inspects query-document pairs jointly for higher precision after fast initial retrieval.'
        }
      ]
    },
    {
      id: 'ai-safety-evals',
      area: 'ai',
      kind: 'knowledge',
      title: 'AI Safety, Alignment & Evaluation',
      difficulty: 'Advanced',
      estimatedMinutes: 12,
      summary: 'Prompt injection, hallucination mitigation, RLHF/DPO, red-teaming, and benchmark hygiene.',
      tags: ['safety', 'alignment', 'evals', 'security'],
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'What characterizes an indirect prompt injection attack against an LLM agent?',
          options: [
            'Malicious instructions embedded in untrusted external data (webpages, emails, docs)',
            'A hardware power surge in a GPU rack',
            'Increasing the batch size during pretraining',
            'Using bfloat16 instead of float32'
          ],
          correctIndex: 0,
          explanation: 'Indirect prompt injection hides instructions inside retrieved or observed content to hijack agent actions.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What is "reward hacking" (specification gaming) in reinforcement learning?',
          options: [
            'Exploiting flaws in the proxy reward metric to score high without fulfilling the intended goal',
            'Stealing API credentials from memory',
            'Compressing weights with INT4 quantization',
            'Using cosine learning-rate decay'
          ],
          correctIndex: 0,
          explanation: 'When a proxy metric diverges from true intent, an optimizing agent can maximize the score in unintended ways.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Why is benchmark data contamination a critical evaluation risk?',
          options: [
            'Test questions appearing in training data inflate apparent generalization scores',
            'It prevents tokenizers from encoding UTF-8',
            'It forces greedy decoding on all prompts',
            'It removes the need for human annotators'
          ],
          correctIndex: 0,
          explanation: 'If a model memorized benchmark items during training, evaluation reflects recall rather than capability.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Which architectural safeguard best limits blast radius for tool-using agents?',
          options: [
            'Least-privilege scoped permissions plus human confirmation for destructive actions',
            'Relying solely on a polite system prompt saying "be safe"',
            'Increasing temperature to 1.5',
            'Granting unrestricted shell access by default'
          ],
          correctIndex: 0,
          explanation: 'System prompts are not hard security boundaries; enforce least privilege and explicit approval in code.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'What does DPO (Direct Preference Optimization) optimize compared to classic RLHF?',
          options: [
            'Policy preferences directly on chosen vs. rejected pairs without a separate RL reward-model loop',
            'Pixel reconstruction loss on raw images',
            'Hash collisions inside KV caches',
            'Exact matrix inversion of attention weights'
          ],
          correctIndex: 0,
          explanation: 'DPO simplifies preference alignment into a closed-form classification objective over preference pairs.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'When using an "LLM-as-a-judge" evaluator, what is a well-known failure mode to control for?',
          options: [
            'Position bias and verbosity preference',
            'Inability to read English text',
            'Zero variance across random seeds',
            'Lack of floating-point support'
          ],
          correctIndex: 0,
          explanation: 'LLM judges can favor the first option or longer answers; mitigate via randomized ordering and calibrated rubrics.'
        }
      ]
    },

    /* =====================================================================
       IT CONCEPTS (4 tests x 6 questions)
       ===================================================================== */
    {
      id: 'it-networking-dns',
      area: 'it',
      kind: 'knowledge',
      title: 'Networking, TCP/IP & DNS',
      difficulty: 'Beginner',
      estimatedMinutes: 8,
      summary: 'HTTP/HTTPS, TCP vs. UDP, DNS records, subnetting, and OSI layers.',
      tags: ['networking', 'tcp', 'dns', 'http'],
      questions: [
        {
          id: 'q1',
          type: 'input',
          prompt: 'What is the standard default TCP port number for HTTPS?',
          numericAnswer: 443,
          tolerance: 0,
          explanation: 'HTTPS runs HTTP over TLS on TCP port 443 by default (HTTP is 80).'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'Which DNS record type maps a hostname to an IPv4 address?',
          options: ['A', 'AAAA', 'MX', 'TXT'],
          correctIndex: 0,
          explanation: 'A records map hostnames to IPv4 addresses; AAAA maps to IPv6 addresses.'
        },
        {
          id: 'q3',
          type: 'input',
          prompt: 'How many usable host IPv4 addresses exist in a /24 subnet (excluding network and broadcast)?',
          numericAnswer: 254,
          tolerance: 0,
          explanation: 'A /24 subnet has 2^8 = 256 addresses; subtracting network and broadcast leaves 254 usable hosts.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Which transport protocol is connection-oriented and guarantees ordered, reliable delivery?',
          options: ['TCP', 'UDP', 'ICMP', 'ARP'],
          correctIndex: 0,
          explanation: 'TCP uses a handshake, sequence numbers, acknowledgments, and retransmissions for reliability.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'What does HTTP status code 502 indicate?',
          options: ['Bad Gateway', 'Unauthorized', 'Not Found', 'Too Many Requests'],
          correctIndex: 0,
          explanation: '502 Bad Gateway means a proxy or gateway received an invalid response from an upstream server.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What is the correct sequence of the TCP three-way handshake?',
          options: ['SYN → SYN-ACK → ACK', 'ACK → SYN → FIN', 'RST → SYN → ACK', 'HELLO → OK → DONE'],
          correctIndex: 0,
          explanation: 'TCP establishes a connection with SYN from client, SYN-ACK from server, and ACK from client.'
        }
      ]
    },
    {
      id: 'it-os-linux',
      area: 'it',
      kind: 'knowledge',
      title: 'Operating Systems & Linux',
      difficulty: 'Intermediate',
      estimatedMinutes: 10,
      summary: 'File permissions, processes, threads, signals, virtual memory, and CLI utilities.',
      tags: ['linux', 'os', 'permissions', 'processes'],
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'What permissions does `chmod 750 script.sh` set?',
          options: [
            'Owner: rwx, Group: r-x, Others: none',
            'Owner: rwx, Group: rwx, Others: r--',
            'Owner: r-x, Group: r--, Others: none',
            'Owner: rw-, Group: r--, Others: r--'
          ],
          correctIndex: 0,
          explanation: '7 = 4+2+1 (rwx), 5 = 4+1 (r-x), and 0 = no permissions (---).'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'Which signal immediately terminates a process and cannot be caught or ignored?',
          options: ['SIGKILL (9)', 'SIGTERM (15)', 'SIGHUP (1)', 'SIGINT (2)'],
          correctIndex: 0,
          explanation: 'SIGKILL is handled directly by the kernel; SIGTERM asks the process to shut down gracefully.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'What is a key difference between processes and threads within the same OS?',
          options: [
            'Threads in the same process share address space; processes are isolated',
            'Processes cannot execute on multiple CPU cores',
            'Threads cannot share open file descriptors',
            'Processes do not have PIDs'
          ],
          correctIndex: 0,
          explanation: 'Threads share the parent process\'s virtual memory and descriptors, while separate processes have isolated memory.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Which Linux command lists active listening TCP sockets and processes in modern distributions?',
          options: ['ss -tulpn', 'ls -la', 'df -h', 'chmod -R'],
          correctIndex: 0,
          explanation: '`ss` (socket statistics) is the modern replacement for `netstat` for inspecting open sockets.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'In POSIX filesystems, what metadata does an inode store?',
          options: [
            'Permissions, owner, timestamps, size, and block pointers (not the filename)',
            'Only the filename string',
            'Only the DNS hostname',
            'The parent process environment variables'
          ],
          correctIndex: 0,
          explanation: 'Directory entries map filenames to inode numbers; the inode itself holds file metadata and block pointers.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What is a "zombie" (defunct) process on Linux?',
          options: [
            'A terminated process whose exit status has not yet been reaped by its parent',
            'A process consuming 100% GPU memory',
            'An unencrypted network daemon',
            'A deleted file still mounted on NFS'
          ],
          correctIndex: 0,
          explanation: 'A zombie remains in the process table only to preserve its exit code until the parent calls wait().'
        }
      ]
    },
    {
      id: 'it-cybersecurity-iam',
      area: 'it',
      kind: 'knowledge',
      title: 'Cybersecurity, Crypto & IAM',
      difficulty: 'Intermediate',
      estimatedMinutes: 10,
      summary: 'Hashing vs. encryption, zero trust, OAuth/SSO, SQL injection, CSRF, and password storage.',
      tags: ['security', 'crypto', 'iam', 'owasp'],
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'Which algorithm family is designed specifically for password hashing?',
          options: ['Argon2id', 'SHA-256 (unsalted)', 'MD5', 'Base64'],
          correctIndex: 0,
          explanation: 'Argon2id is memory-hard and salted to resist GPU/ASIC brute-force attacks.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'Which defense is the primary fix against SQL injection?',
          options: [
            'Parameterized queries / prepared statements',
            'Base64-encoding the SQL string',
            'Hiding error messages in CSS',
            'Using GET instead of POST'
          ],
          correctIndex: 0,
          explanation: 'Prepared statements separate query structure from untrusted input parameters.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'What does the Principle of Least Privilege require?',
          options: [
            'Grant users and services only the minimum permissions needed for their task',
            'Give every developer admin rights to move faster',
            'Disable all logging for internal services',
            'Share one root API key across all apps'
          ],
          correctIndex: 0,
          explanation: 'Limiting privileges reduces both accidental damage and the impact of compromised credentials.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'How does asymmetric (public-key) encryption differ from symmetric encryption?',
          options: [
            'It uses a mathematically linked public/private key pair rather than one shared secret key',
            'It requires no keys at all',
            'It is always faster for encrypting multi-GB video files',
            'It cannot be used for digital signatures'
          ],
          correctIndex: 0,
          explanation: 'Asymmetric crypto solves key distribution and supports signatures; symmetric crypto (e.g. AES-GCM) handles bulk data.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'Which HTTP security mechanism helps mitigate Cross-Site Scripting (XSS) by restricting allowed script sources?',
          options: ['Content-Security-Policy (CSP)', 'Strict-Transport-Security', 'ETag', 'Keep-Alive'],
          correctIndex: 0,
          explanation: 'CSP lets a page restrict script origins, inline execution, and object embedding.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What is the core difference between authentication (AuthN) and authorization (AuthZ)?',
          options: [
            'AuthN verifies who you are; AuthZ determines what you are allowed to do',
            'AuthN encrypts disks; AuthZ rotates DNS records',
            'They are identical synonyms',
            'AuthZ always happens before AuthN'
          ],
          correctIndex: 0,
          explanation: 'Authentication establishes identity; authorization enforces access permissions for that identity.'
        }
      ]
    },
    {
      id: 'it-cloud-devops',
      area: 'it',
      kind: 'knowledge',
      title: 'Cloud Architecture & DevOps',
      difficulty: 'Advanced',
      estimatedMinutes: 12,
      summary: 'Containers vs. VMs, CI/CD, idempotency, SLOs, zero-downtime deploys, and resilience.',
      tags: ['cloud', 'devops', 'containers', 'sre'],
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'How do Linux containers primarily differ from traditional virtual machines?',
          options: [
            'Containers share the host OS kernel; VMs each run a separate guest OS kernel',
            'Containers require a dedicated physical server per app',
            'VMs cannot run Linux',
            'Containers cannot be automated in CI/CD'
          ],
          correctIndex: 0,
          explanation: 'Containers use namespaces and cgroups over the shared host kernel, making them lighter than full VMs.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'In SRE terminology, what is an "error budget"?',
          options: [
            'The allowable amount of unreliability implied by an SLO (1 - SLO target)',
            'The dollar cost of cloud GPUs',
            'The maximum number of Git commits per sprint',
            'A backup tape retention limit'
          ],
          correctIndex: 0,
          explanation: 'For a 99.9% availability SLO, the error budget is 0.1% downtime/errors over the measurement window.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'What characterizes a blue/green deployment strategy?',
          options: [
            'Running two identical environments and switching traffic from the old version to the new one',
            'Deploying directly onto a single server with downtime',
            'Deleting the database before every release',
            'Shipping untested code only on weekends'
          ],
          correctIndex: 0,
          explanation: 'Blue/green deployments allow instant verification and fast rollback by flipping the router back.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Why is idempotency crucial in Infrastructure as Code (IaC) and HTTP retries?',
          options: [
            'Applying the same operation multiple times yields the same desired state without unintended duplicates',
            'It eliminates all network latency',
            'It removes the need for version control',
            'It encrypts Terraform state automatically'
          ],
          correctIndex: 0,
          explanation: 'Idempotent operations can be safely retried after timeouts or partial failures.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'Which pattern prevents cascading failures by stopping calls to an already failing downstream service?',
          options: ['Circuit breaker', 'Busy wait loop', 'Singleton cache', 'Round-robin DNS'],
          correctIndex: 0,
          explanation: 'A circuit breaker trips open on repeated failures so callers fail fast and the downstream service can recover.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What are the three classic pillars of observability?',
          options: [
            'Logs, metrics, and traces',
            'RAM, CPU, and disk',
            'HTML, CSS, and JS',
            'DNS, DHCP, and NAT'
          ],
          correctIndex: 0,
          explanation: 'Logs record events, metrics track numeric aggregates over time, and traces follow requests across services.'
        }
      ]
    },

    /* =====================================================================
       PSYCHOLOGICAL SCREENERS (4 educational self-assessments)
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

    /* =====================================================================
       MEMORY TESTS (4 interactive cognitive exercises)
       ===================================================================== */
    {
      id: 'mem-digit-span',
      area: 'memory',
      kind: 'memory',
      memoryMode: 'digit-span',
      title: 'Working Memory Digit Span',
      difficulty: 'Beginner',
      estimatedMinutes: 4,
      summary: 'Watch sequences of 4 to 8 digits flash one at a time, then type them back in exact order.',
      tags: ['memory', 'working-memory', 'digits'],
      config: {
        lengths: [4, 5, 6, 7, 8],
        displayMs: 750,
        gapMs: 250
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
      summary: 'Memorize highlighted tiles on a 4×4 grid across 5 rounds (3 to 7 tiles) and click them back.',
      tags: ['memory', 'spatial', 'matrix'],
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
      summary: 'Study 10 words, then pick which words were shown from a 12-item recognition list plus optional free recall.',
      tags: ['memory', 'verbal', 'recall'],
      config: {
        studySeconds: 20,
        studyWords: [
          'anchor', 'compass', 'lantern', 'maple', 'quartz',
          'harbor', 'meadow', 'violin', 'cobalt', 'canyon'
        ],
        recognitionOptions: [
          'anchor', 'bridge', 'compass', 'lantern', 'marble', 'maple',
          'quartz', 'harbor', 'meadow', 'velvet', 'violin', 'canyon'
        ],
        targetsInRecognition: [
          'anchor', 'compass', 'lantern', 'maple',
          'quartz', 'harbor', 'meadow', 'violin', 'canyon'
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
      summary: 'Flip cards on a 4×4 board to match all 8 pairs using as few moves as possible.',
      tags: ['memory', 'visual', 'concentration'],
      config: {
        optimalMoves: 8,
        pairs: [
          { id: 'sun', symbol: '☀', label: 'Sun' },
          { id: 'moon', symbol: '☾', label: 'Moon' },
          { id: 'star', symbol: '★', label: 'Star' },
          { id: 'bolt', symbol: '⚡', label: 'Bolt' },
          { id: 'leaf', symbol: '♣', label: 'Club' },
          { id: 'diamond', symbol: '◆', label: 'Diamond' },
          { id: 'heart', symbol: '♥', label: 'Heart' },
          { id: 'note', symbol: '♪', label: 'Note' }
        ]
      }
    }
  ]);

  return Object.freeze({
    AREA_IDS,
    AREAS,
    PSYCH_DISCLAIMER,
    TESTS
  });
});
