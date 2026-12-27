/* ==========================================================================
   apps/testing/tests-data-knowledge.js
   18 knowledge tests (6 Mathematics, 6 AI, 6 IT Concepts).
   - Each test holds an 8-question bank; attempts randomly sample 6 in random
     order with shuffled choice options.
   - Every choice question includes `optionExplanations` matching `options`.
   - Every input question includes worked `explanation` and `commonMistake`.
   - Every test includes a rich `studyGuide`.
   Zero external dependencies. UMD: window.TestingCatalogKnowledge / module.exports
   ========================================================================== */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.TestingCatalogKnowledge = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const KNOWLEDGE_TESTS = Object.freeze([
    /* =====================================================================
       MATHEMATICS (6 tests x 8 questions)
       ===================================================================== */
    {
      id: 'math-algebra-linear',
      area: 'mathematics',
      kind: 'knowledge',
      title: 'Algebra & Linear Systems',
      difficulty: 'Beginner',
      estimatedMinutes: 8,
      questionsPerAttempt: 6,
      summary: 'Solve linear equations, systems, determinants, dot products, matrix rank, and eigenvalues.',
      tags: ['algebra', 'matrices', 'vectors'],
      studyGuide: {
        overview: 'Linear algebra models relationships with straight lines, planes, vectors, and linear transformations (matrices). It is the backbone of computer graphics, physics, and machine learning.',
        keyConcepts: [
          { term: 'Determinant (2×2)', explanation: 'For [[a, b], [c, d]], det = ad − bc. It measures area scaling and tells you if a matrix is invertible (det ≠ 0).' },
          { term: 'Dot Product', explanation: 'u · v = Σ u_i v_i. Equals 0 when two vectors are orthogonal (perpendicular).' },
          { term: 'Eigenvalues & Eigenvectors', explanation: 'For Av = λv, v keeps its direction under A while λ scales its length. Diagonal matrices expose eigenvalues directly on the diagonal.' },
          { term: 'Trace & Rank', explanation: 'Trace is the sum of diagonal entries (also the sum of eigenvalues). Rank is the number of linearly independent rows or columns.' }
        ],
        workedExamples: [
          'System elimination: If x + y = 10 and x − y = 4, add both equations to cancel y: 2x = 14 ⇒ x = 7, then y = 3.',
          'Dot product: (2, −3, 4) · (5, 1, 2) = 2(5) + (−3)(1) + 4(2) = 10 − 3 + 8 = 15.'
        ],
        commonPitfalls: [
          'Swapping the subtraction sign in determinants (computing ad + bc instead of ad − bc).',
          'Forgetting that matrix multiplication is not commutative: AB ≠ BA in general.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'input',
          prompt: 'Solve for x: 3x − 7 = 20',
          numericAnswer: 9,
          tolerance: 0.001,
          explanation: 'Add 7 to both sides to get 3x = 27, then divide by 3 to get x = 9.',
          commonMistake: 'Subtracting 7 instead of adding it (getting 13/3) or forgetting to divide 27 by 3.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What is the determinant of the 2×2 matrix [[4, 2], [1, 3]]?',
          options: ['10', '14', '6', '12'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: ad − bc = (4)(3) − (2)(1) = 12 − 2 = 10.',
            'Incorrect: 14 comes from adding ad + bc (12 + 2) instead of subtracting.',
            'Incorrect: 6 comes from swapping terms or miscomputing (4)(2) − (1)(2).',
            'Incorrect: 12 is only the main diagonal product ad; you must subtract bc = 2.'
          ],
          explanation: 'The 2×2 determinant formula is ad − bc = 12 − 2 = 10.'
        },
        {
          id: 'q3',
          type: 'input',
          prompt: 'Compute the dot product of u = (2, −3, 4) and v = (5, 1, 2).',
          numericAnswer: 15,
          tolerance: 0.001,
          explanation: 'Multiply matching components and sum: (2)(5) + (−3)(1) + (4)(2) = 10 − 3 + 8 = 15.',
          commonMistake: 'Treating (−3)(1) as +3, which yields 21 instead of 15.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'For the linear system x + y = 10 and x − y = 4, what is (x, y)?',
          options: ['(7, 3)', '(6, 4)', '(8, 2)', '(5, 5)'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: 7 + 3 = 10 and 7 − 3 = 4.',
            'Incorrect: 6 + 4 = 10, but 6 − 4 = 2 ≠ 4.',
            'Incorrect: 8 + 2 = 10, but 8 − 2 = 6 ≠ 4.',
            'Incorrect: 5 + 5 = 10, but 5 − 5 = 0 ≠ 4.'
          ],
          explanation: 'Adding the two equations eliminates y: 2x = 14 ⇒ x = 7, y = 3.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'A square matrix A is invertible if and only if:',
          options: [
            'Its determinant is non-zero',
            'All diagonal entries are 1',
            'It is symmetric (A = Aᵀ)',
            'Its trace is positive'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: det(A) ≠ 0 means A does not collapse volume to zero, so A⁻¹ exists.',
            'Incorrect: That describes unit-diagonal matrices; many invertible matrices (like 2I) do not have 1s on the diagonal.',
            'Incorrect: A symmetric matrix like the zero matrix is not invertible, and asymmetric matrices can be invertible.',
            'Incorrect: For example, diag(1, −1) has trace 0 yet is its own inverse.'
          ],
          explanation: 'A square matrix over a field is invertible iff det(A) ≠ 0.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What are the eigenvalues of diag(5, −2)?',
          options: ['5 and −2', '3 and −10', '25 and 4', '1 and 0'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Diagonal matrices scale basis vectors e₁ by 5 and e₂ by −2.',
            'Incorrect: 3 is the trace (sum) and −10 is the determinant (product), not the eigenvalues themselves.',
            'Incorrect: 25 and 4 are the squared eigenvalues (eigenvalues of A²).',
            'Incorrect: 1 and 0 would imply the matrix is singular and has a zero diagonal entry.'
          ],
          explanation: 'The eigenvalues of any diagonal or triangular matrix are its diagonal entries.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'Two non-zero vectors u and v are orthogonal if and only if:',
          options: ['u · v = 0', 'u · v = 1', 'u + v = 0', '||u|| = ||v||'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Since u · v = ||u|| ||v|| cos(θ), zero dot product means θ = 90°.',
            'Incorrect: u · v = 1 depends on vector magnitudes and does not imply perpendicularity.',
            'Incorrect: u + v = 0 means opposite direction (180°), not perpendicular (90°).',
            'Incorrect: Equal lengths say nothing about the angle between two vectors.'
          ],
          explanation: 'Orthogonality is defined by a zero inner/dot product.'
        },
        {
          id: 'q8',
          type: 'input',
          prompt: 'What is the trace of the 3×3 matrix [[2, 9, 1], [0, 5, −3], [4, 7, −1]]?',
          numericAnswer: 6,
          tolerance: 0.001,
          explanation: 'The trace is the sum of the main diagonal entries: 2 + 5 + (−1) = 6.',
          commonMistake: 'Summing all 9 entries of the matrix or reading the anti-diagonal (1 + 5 + 4 = 10).'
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
      questionsPerAttempt: 6,
      summary: 'Derivatives, chain/product rules, definite integrals, gradients, convexity, and Taylor approximations.',
      tags: ['calculus', 'derivatives', 'gradients'],
      studyGuide: {
        overview: 'Calculus quantifies rates of change (derivatives) and accumulation (integrals). Optimization uses derivatives and gradients to locate minima and maxima of objective functions.',
        keyConcepts: [
          { term: 'Power & Chain Rule', explanation: 'd/dx[xⁿ] = n xⁿ⁻¹. For nested functions, d/dx[f(g(x))] = f′(g(x)) · g′(x).' },
          { term: 'Gradient (∇f)', explanation: 'Vector of partial derivatives pointing in the direction of steepest ascent; gradient descent steps in −∇f.' },
          { term: 'Convexity', explanation: 'A function whose epigraph is convex; every local minimum is guaranteed to be a global minimum.' },
          { term: 'Fundamental Theorem', explanation: '∫ₐᵇ f′(x) dx = f(b) − f(a) connects antiderivatives directly to signed area.' }
        ],
        workedExamples: [
          'Minimum of x² − 8x + 20: set f′(x) = 2x − 8 = 0 ⇒ x = 4. Since f″(x) = 2 > 0, x = 4 is a global minimum.',
          '∫₀⁴ 2x dx = [x²]₀⁴ = 4² − 0² = 16.'
        ],
        commonPitfalls: [
          'Forgetting the inner derivative g′(x) when applying the chain rule.',
          'Moving in +∇f instead of −∇f when trying to minimize a loss function.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'What is the derivative of f(x) = 4x³ − 6x + 9?',
          options: ['12x² − 6', '12x² + 9', '4x² − 6', '12x³ − 6'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: d/dx(4x³) = 12x², d/dx(−6x) = −6, and d/dx(9) = 0.',
            'Incorrect: The constant +9 differentiates to 0 and should not remain.',
            'Incorrect: Missing the factor of 3 from the power rule on 4x³.',
            'Incorrect: Forgot to decrement the exponent from 3 to 2.'
          ],
          explanation: 'Applying the power rule term-by-term gives f′(x) = 12x² − 6.'
        },
        {
          id: 'q2',
          type: 'input',
          prompt: 'Evaluate the definite integral of 2x dx from x = 0 to x = 4.',
          numericAnswer: 16,
          tolerance: 0.001,
          explanation: 'Antiderivative of 2x is x². Evaluating [x²]₀⁴ gives 16 − 0 = 16.',
          commonMistake: 'Forgetting to square the upper limit (getting 8) or dropping the factor of 2 incorrectly (getting 8).'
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
          optionExplanations: [
            'Correct: Directional derivative ∇f · u is maximized when unit vector u aligns with ∇f.',
            'Incorrect: Steepest descent is −∇f, the negative gradient.',
            'Incorrect: The gradient is perpendicular (normal) to level curves, not tangent.',
            'Incorrect: Only special functions centered at 0 point opposite or toward the origin.'
          ],
          explanation: 'The gradient points along steepest local increase; negate it for descent.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'By the chain rule, what is d/dx [sin(3x)]?',
          options: ['3cos(3x)', 'cos(3x)', '−3cos(3x)', '3sin(3x)'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Outer derivative cos(3x) times inner derivative d/dx(3x) = 3.',
            'Incorrect: Missing the inner derivative factor of 3.',
            'Incorrect: The derivative of sin is +cos, not −cos.',
            'Incorrect: Confuses the derivative of sin with sin itself.'
          ],
          explanation: 'Chain rule gives cos(3x) · 3 = 3cos(3x).'
        },
        {
          id: 'q5',
          type: 'input',
          prompt: 'At what x does f(x) = x² − 8x + 20 reach its global minimum?',
          numericAnswer: 4,
          tolerance: 0.001,
          explanation: 'Set f′(x) = 2x − 8 = 0 ⇒ x = 4. Because f″(x) = 2 > 0, it is a global minimum.',
          commonMistake: 'Entering the minimum value f(4) = 4 works by coincidence here, or reporting −4 from a sign error.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'For a differentiable convex function f on ℝⁿ, any local minimum is always:',
          options: [
            'A global minimum',
            'On the boundary only',
            'Strictly unique even on flat plateaus',
            'A saddle point'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Convexity ensures the function never dips lower elsewhere.',
            'Incorrect: Unconstrained convex functions commonly minimize in the interior.',
            'Incorrect: Non-strictly convex functions (like constants or ReLU) have infinitely many tied minima.',
            'Incorrect: A local minimum satisfies f(x) ≤ f(y) locally, not a saddle point.'
          ],
          explanation: 'Every local minimum of a convex function is automatically global.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What is the derivative of f(x) = e^(2x)?',
          options: ['2e^(2x)', 'e^(2x)', '2xe^(2x−1)', 'e^2'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: d/dx[eᵘ] = eᵘ · u′, so u = 2x gives 2e^(2x).',
            'Incorrect: Forgot the inner derivative 2 from the chain rule.',
            'Incorrect: Misapplied the power rule to an exponential function.',
            'Incorrect: Treated e^(2x) as a linear term.'
          ],
          explanation: 'Exponentials differentiate to themselves times the exponent\'s derivative.'
        },
        {
          id: 'q8',
          type: 'input',
          prompt: 'Find the slope of the tangent line to y = x³ at x = 2.',
          numericAnswer: 12,
          tolerance: 0.001,
          explanation: 'y′ = 3x². Substituting x = 2 gives 3(2²) = 3(4) = 12.',
          commonMistake: 'Returning y(2) = 8 instead of y′(2) = 12.'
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
      questionsPerAttempt: 6,
      summary: 'Conditional probability, Bayes rule, expectation, variance, distributions, and CLT.',
      tags: ['probability', 'statistics', 'bayes'],
      studyGuide: {
        overview: 'Probability reasons forward from models to data; statistics infers models from observed data under uncertainty.',
        keyConcepts: [
          { term: 'Bayes\' Theorem', explanation: 'P(A|B) = P(B|A)P(A) / P(B). Updates prior belief P(A) after observing evidence B.' },
          { term: 'Expectation & Linearity', explanation: 'E[X + Y] = E[X] + E[Y] holds ALWAYS, even if X and Y are dependent.' },
          { term: 'Variance of Sum', explanation: 'Var(X + Y) = Var(X) + Var(Y) + 2Cov(X, Y). Only reduces to Var(X) + Var(Y) when uncorrelated/independent.' },
          { term: 'Empirical Rule', explanation: 'For a Normal distribution: ~68% within ±1σ, ~95% within ±2σ, ~99.7% within ±3σ.' }
        ],
        workedExamples: [
          'Two fair dice sum to 7 in 6 of 36 outcomes: (1,6),(2,5),(3,4),(4,3),(5,2),(6,1) ⇒ P = 6/36 = 1/6.',
          'Expected value of one fair die: (1+2+3+4+5+6)/6 = 21/6 = 3.5.'
        ],
        commonPitfalls: [
          'Confusing P(A|B) with P(B|A) (the prosecutor\'s fallacy / base-rate neglect).',
          'Adding standard deviations directly instead of adding variances.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'When rolling two fair 6-sided dice, what is P(sum = 7)?',
          options: ['1/6', '1/12', '5/36', '7/36'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: 6 favorable ordered pairs out of 36 total = 6/36 = 1/6.',
            'Incorrect: 1/12 (3/36) undercounts the ordered pairs.',
            'Incorrect: 5/36 is the probability of rolling a sum of 6 or 8.',
            'Incorrect: 7/36 mistakes the target sum for the number of favorable outcomes.'
          ],
          explanation: 'There are 6 ways to roll a 7 across 36 equally likely pairs: 6/36 = 1/6.'
        },
        {
          id: 'q2',
          type: 'input',
          prompt: 'What is the expected value E[X] of a fair 6-sided die roll?',
          numericAnswer: 3.5,
          tolerance: 0.01,
          explanation: 'E[X] = (1 + 2 + 3 + 4 + 5 + 6) / 6 = 21 / 6 = 3.5.',
          commonMistake: 'Rounding to 3 or 4 because a die cannot land on 3.5; expectation is a long-run average.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Bayes\' theorem expresses P(A|B) as:',
          options: [
            'P(B|A) · P(A) / P(B)',
            'P(A) · P(B) / P(B|A)',
            'P(A ∪ B) − P(B)',
            'P(B|A) + P(A) − P(B)'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Follows directly from P(A ∩ B) = P(A|B)P(B) = P(B|A)P(A).',
            'Incorrect: Inverts the ratio and can produce values > 1.',
            'Incorrect: P(A ∪ B) − P(B) equals P(A \ B), not a conditional probability.',
            'Incorrect: Probabilities multiply for joint events rather than add/subtract like this.'
          ],
          explanation: 'P(A|B) = P(B|A)P(A) / P(B) whenever P(B) > 0.'
        },
        {
          id: 'q4',
          type: 'input',
          prompt: 'Compute the mean of [2, 4, 4, 4, 5, 5, 7, 9].',
          numericAnswer: 5,
          tolerance: 0.001,
          explanation: 'Sum = 2+4+4+4+5+5+7+9 = 40; dividing by 8 elements gives mean = 5.',
          commonMistake: 'Dividing by 7 or picking the mode (4) instead of the arithmetic mean.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'If X and Y are independent random variables, what is Var(X + Y)?',
          options: [
            'Var(X) + Var(Y)',
            'Var(X) · Var(Y)',
            'sqrt(Var(X) + Var(Y))',
            'Var(X) − Var(Y)'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Independence implies Cov(X, Y) = 0, so variances add cleanly.',
            'Incorrect: Variances never multiply for sums of variables.',
            'Incorrect: That is the standard deviation of the sum, not the variance.',
            'Incorrect: Adding an independent source of noise increases uncertainty; Var(X − Y) is also Var(X) + Var(Y).'
          ],
          explanation: 'For independent variables, Var(X ± Y) = Var(X) + Var(Y).'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'About what share of a Normal distribution lies within ±1 standard deviation of the mean?',
          options: ['68%', '95%', '50%', '99.7%'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: The 68-95-99.7 rule places ~68.27% within ±1σ.',
            'Incorrect: 95% corresponds to ±2σ.',
            'Incorrect: 50% lies within roughly ±0.67σ (the interquartile range).',
            'Incorrect: 99.7% corresponds to ±3σ.'
          ],
          explanation: 'Roughly 68% falls within ±1σ of the mean in a Gaussian distribution.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What does the Central Limit Theorem (CLT) state about the mean of many i.i.d. samples with finite variance?',
          options: [
            'Its distribution approaches a Normal distribution as sample size grows',
            'Every individual data point becomes normally distributed',
            'The sample variance grows toward infinity',
            'The sample mean always equals zero'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Regardless of the original population shape, the sampling distribution of the mean approaches Normal.',
            'Incorrect: Raw data retains its original distribution; only the average bell-curves.',
            'Incorrect: The variance of the sample mean shrinks as σ²/n.',
            'Incorrect: The sample mean converges toward the true population mean μ, not 0.'
          ],
          explanation: 'CLT justifies Normal approximations for sample means and sums.'
        },
        {
          id: 'q8',
          type: 'input',
          prompt: 'What is the median of the unsorted list [12, 3, 9, 7, 15]?',
          numericAnswer: 9,
          tolerance: 0.001,
          explanation: 'Sorting yields [3, 7, 9, 12, 15]. The middle (3rd) value is 9.',
          commonMistake: 'Taking the middle element before sorting (which would also give 9 here only by luck on some lists — always sort first!).'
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
      questionsPerAttempt: 6,
      summary: 'Propositional logic, sets, combinatorics, graph theory, modular arithmetic, and proof techniques.',
      tags: ['discrete', 'logic', 'combinatorics', 'graphs'],
      studyGuide: {
        overview: 'Discrete mathematics studies countable structures—logic, sets, graphs, and integers—forming the theoretical foundation of computer science and cryptography.',
        keyConcepts: [
          { term: 'De Morgan\'s Laws', explanation: '¬(P ∧ Q) ≡ ¬P ∨ ¬Q and ¬(P ∨ Q) ≡ ¬P ∧ ¬Q.' },
          { term: 'Contrapositive', explanation: 'P → Q is logically equivalent to ¬Q → ¬P (but NOT to the converse Q → P).' },
          { term: 'Trees & Graphs', explanation: 'A connected acyclic graph on n vertices has exactly n − 1 edges. By the Handshaking Lemma, Σ deg(v) = 2|E|.' },
          { term: 'Combinatorics', explanation: 'A set of size n has 2ⁿ subsets. C(n, k) = n! / (k!(n−k)!) counts unordered choices.' }
        ],
        workedExamples: [
          'C(6, 2) = (6 × 5) / 2 = 15 unordered pairs.',
          '(17 + 28) mod 12 = 45 mod 12 = 9 because 45 = 3 × 12 + 9.'
        ],
        commonPitfalls: [
          'Confusing the converse (Q → P) or inverse (¬P → ¬Q) with the contrapositive (¬Q → ¬P).',
          'Forgetting to divide by k! when order does not matter (permutations vs. combinations).'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'By De Morgan\'s law, ¬(P ∧ Q) is logically equivalent to:',
          options: ['¬P ∨ ¬Q', '¬P ∧ ¬Q', 'P ∨ ¬Q', '¬(P ∨ Q)'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Negating AND flips it to OR and negates each operand.',
            'Incorrect: ¬P ∧ ¬Q is equivalent to ¬(P ∨ Q), not ¬(P ∧ Q).',
            'Incorrect: When P is true and Q is true, ¬(P ∧ Q) is false while P ∨ ¬Q is true.',
            'Incorrect: Negating OR is strictly stronger than negating AND.'
          ],
          explanation: 'De Morgan\'s law flips conjunction/disjunction under negation.'
        },
        {
          id: 'q2',
          type: 'input',
          prompt: 'How many subsets does a set with 5 elements have?',
          numericAnswer: 32,
          tolerance: 0.001,
          explanation: 'Each element is independently included or excluded: 2⁵ = 32 subsets (including ∅ and the set itself).',
          commonMistake: 'Excluding the empty set (31) or computing 5² = 25 instead of 2⁵.'
        },
        {
          id: 'q3',
          type: 'input',
          prompt: 'Compute the binomial coefficient C(6, 2).',
          numericAnswer: 15,
          tolerance: 0.001,
          explanation: 'C(6, 2) = 6! / (2! · 4!) = (6 · 5) / 2 = 15.',
          commonMistake: 'Computing permutations P(6, 2) = 30 without dividing out the 2! orderings.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'How many edges does every tree with n vertices have?',
          options: ['n − 1', 'n', 'n(n − 1) / 2', '2n'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Adding one edge creates a cycle; removing one disconnects the tree.',
            'Incorrect: A connected graph with n edges always contains exactly one cycle.',
            'Incorrect: n(n − 1) / 2 is a complete graph Kₙ, not a tree.',
            'Incorrect: Too many edges for an acyclic graph on n ≥ 2 vertices.'
          ],
          explanation: 'A tree is minimally connected and maximally acyclic: |E| = |V| − 1.'
        },
        {
          id: 'q5',
          type: 'input',
          prompt: 'What is (17 + 28) mod 12?',
          numericAnswer: 9,
          tolerance: 0.001,
          explanation: '17 + 28 = 45, and 45 = 3·12 + 9, so the remainder is 9.',
          commonMistake: 'Returning the quotient 3 instead of the remainder 9.'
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
          optionExplanations: [
            'Correct: ¬Q → ¬P always shares the exact truth table of P → Q.',
            'Incorrect: Q → P is the converse, not logically equivalent in general.',
            'Incorrect: ¬P → ¬Q is the inverse (equivalent to the converse, not the original).',
            'Incorrect: P ∧ ¬Q is the negation of P → Q.'
          ],
          explanation: 'Flip and negate both sides to form the equivalent contrapositive.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'By the Pigeonhole Principle, if 13 objects are placed into 12 boxes, then:',
          options: [
            'At least one box contains at least 2 objects',
            'Every box contains at least 1 object',
            'Exactly one box is empty',
            'Every box contains at most 1 object'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: If every box had ≤ 1 object, at most 12 objects could fit.',
            'Incorrect: All 13 objects could be placed inside a single box.',
            'Incorrect: Up to 11 boxes could be empty.',
            'Incorrect: Impossible when #objects > #boxes.'
          ],
          explanation: 'Placing more items than containers guarantees at least one collision.'
        },
        {
          id: 'q8',
          type: 'input',
          prompt: 'How many edges does a complete simple graph K₅ (5 vertices, all pairs connected) have?',
          numericAnswer: 10,
          tolerance: 0.001,
          explanation: 'C(5, 2) = 5 · 4 / 2 = 10 edges.',
          commonMistake: 'Computing 5 · 4 = 20, which double-counts every undirected edge.'
        }
      ]
    },
    {
      id: 'math-number-theory-geometry',
      area: 'mathematics',
      kind: 'knowledge',
      title: 'Number Theory & Geometry',
      difficulty: 'Beginner',
      estimatedMinutes: 8,
      questionsPerAttempt: 6,
      summary: 'Primes, GCD/LCM, Euclidean algorithm, Pythagorean theorem, angles, and area/volume formulas.',
      tags: ['number-theory', 'geometry', 'primes'],
      studyGuide: {
        overview: 'Number theory studies properties of integers—divisibility, primes, and modular structure—while Euclidean geometry studies distance, angles, areas, and volumes.',
        keyConcepts: [
          { term: 'GCD & LCM', explanation: 'gcd(a, b) · lcm(a, b) = |a · b|. The Euclidean algorithm repeats gcd(a, b) = gcd(b, a mod b).' },
          { term: 'Prime Factorization', explanation: 'Every integer > 1 factors uniquely into primes (Fundamental Theorem of Arithmetic).' },
          { term: 'Pythagorean Theorem', explanation: 'In a right triangle with legs a, b and hypotenuse c: a² + b² = c².' },
          { term: 'Interior Angles', explanation: 'An n-sided polygon has interior angle sum (n − 2) × 180°.' }
        ],
        workedExamples: [
          'gcd(24, 36): 36 mod 24 = 12, then 24 mod 12 = 0 ⇒ gcd = 12.',
          'Right triangle with legs 6 and 8: c = √(6² + 8²) = √(36 + 64) = √100 = 10.'
        ],
        commonPitfalls: [
          'Thinking 1 is a prime number (by definition primes have exactly two distinct positive divisors).',
          'Forgetting the ½ factor in triangle area (½ b h).'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'input',
          prompt: 'What is gcd(24, 36)?',
          numericAnswer: 12,
          tolerance: 0.001,
          explanation: 'Common divisors of 24 and 36 peak at 12 (24 = 2·12, 36 = 3·12).',
          commonMistake: 'Returning the LCM (72) instead of the greatest common divisor (12).'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'Which of the following is the smallest prime number?',
          options: ['2', '1', '3', '0'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: 2 has exactly two positive divisors (1 and 2) and is the only even prime.',
            'Incorrect: 1 is a unit with only one positive divisor, so it is neither prime nor composite.',
            'Incorrect: 3 is prime, but 2 is smaller.',
            'Incorrect: 0 is divisible by every nonzero integer, so it is not prime.'
          ],
          explanation: 'A prime has exactly two distinct positive divisors; 2 is the smallest.'
        },
        {
          id: 'q3',
          type: 'input',
          prompt: 'A right triangle has legs of length 6 and 8. What is the length of its hypotenuse?',
          numericAnswer: 10,
          tolerance: 0.001,
          explanation: 'c = √(6² + 8²) = √(36 + 64) = √100 = 10 (a 3-4-5 triangle scaled by 2).',
          commonMistake: 'Adding legs directly (14) instead of squaring, adding, and taking the square root.'
        },
        {
          id: 'q4',
          type: 'input',
          prompt: 'What is the sum of interior angles (in degrees) of a pentagon (5 sides)?',
          numericAnswer: 540,
          tolerance: 0.001,
          explanation: '(n − 2) × 180° = (5 − 2) × 180° = 3 × 180° = 540°.',
          commonMistake: 'Using n × 180° = 900° or confusing with exterior angle sum (360°).'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'For positive integers a and b, what does gcd(a, b) · lcm(a, b) always equal?',
          options: ['a · b', 'a + b', 'a² + b²', 'a − b'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: For every prime p, min(e₁, e₂) + max(e₁, e₂) = e₁ + e₂, giving the exact factorization of ab.',
            'Incorrect: Multiplication of divisors does not map to addition.',
            'Incorrect: Unrelated quadratic sum.',
            'Incorrect: Difference can be zero or negative while gcd·lcm is strictly positive.'
          ],
          explanation: 'The product of GCD and LCM equals the product of the two numbers.'
        },
        {
          id: 'q6',
          type: 'input',
          prompt: 'What is the area of a triangle with base 14 and height 9?',
          numericAnswer: 63,
          tolerance: 0.001,
          explanation: 'Area = ½ × base × height = ½ × 14 × 9 = 7 × 9 = 63.',
          commonMistake: 'Computing 14 × 9 = 126 (area of the parallelogram) without dividing by 2.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'If a circle\'s radius doubles, how does its area change?',
          options: ['Multiplies by 4', 'Multiplies by 2', 'Multiplies by π', 'Stays the same'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: A = π(2r)² = 4πr², so area scales quadratically with radius.',
            'Incorrect: Circumference (2πr) doubles, not area.',
            'Incorrect: π is already present in both original and new areas.',
            'Incorrect: Area grows rapidly as radius increases.'
          ],
          explanation: 'Area scales as the square of the linear scale factor: 2² = 4.'
        },
        {
          id: 'q8',
          type: 'input',
          prompt: 'What is the least common multiple lcm(6, 8)?',
          numericAnswer: 24,
          tolerance: 0.001,
          explanation: 'gcd(6, 8) = 2, so lcm(6, 8) = (6 × 8) / 2 = 24.',
          commonMistake: 'Multiplying 6 × 8 = 48 without dividing by their shared factor of 2.'
        }
      ]
    },
    {
      id: 'math-differential-transforms',
      area: 'mathematics',
      kind: 'knowledge',
      title: 'Differential Equations & Transforms',
      difficulty: 'Advanced',
      estimatedMinutes: 12,
      questionsPerAttempt: 6,
      summary: 'First/second-order ODEs, exponential growth/decay, Euler\'s formula, Fourier and Laplace transforms.',
      tags: ['ode', 'fourier', 'laplace', 'signals'],
      studyGuide: {
        overview: 'Differential equations describe how systems evolve continuously over time. Fourier and Laplace transforms convert differential equations and convolutions into simpler algebra.',
        keyConcepts: [
          { term: 'Exponential ODE', explanation: 'y′ = ky has general solution y(t) = y₀ e^(kt). Positive k grows; negative k decays.' },
          { term: 'Euler\'s Formula', explanation: 'e^(iθ) = cos(θ) + i sin(θ). Links complex exponentials directly to oscillations.' },
          { term: 'Fourier Transform', explanation: 'Decomposes a time-domain signal into frequency components. Convolution in time = multiplication in frequency.' },
          { term: 'Laplace Transform', explanation: 'Converts differentiation into multiplication by s (minus initial condition terms), ideal for control and circuits.' }
        ],
        workedExamples: [
          'If y′ = −0.5y and y(0) = 10, then y(t) = 10e^(−0.5t).',
          'At θ = π, e^(iπ) = cos(π) + i sin(π) = −1.'
        ],
        commonPitfalls: [
          'Forgetting the initial condition term −y(0) when taking L{y′(t)}.',
          'Confusing time-domain scaling with frequency-domain bandwidth (narrow pulse = wide spectrum).'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'What is the general solution of the ODE y′(t) = k·y(t)?',
          options: ['y(t) = C · e^(kt)', 'y(t) = C · t^k', 'y(t) = k·t + C', 'y(t) = C · sin(kt)'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Differentiating C·e^(kt) returns k·C·e^(kt) = k·y(t).',
            'Incorrect: Differentiating t^k yields k·t^(k−1), not k·t^k.',
            'Incorrect: Derivative is the constant k, independent of y.',
            'Incorrect: sin(kt) satisfies y″ = −k²y, not y′ = ky.'
          ],
          explanation: 'Exponential functions are eigenfunctions of the derivative operator.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'According to Euler\'s formula, what does e^(iπ) equal?',
          options: ['−1', '1', 'i', '0'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: cos(π) + i·sin(π) = −1 + 0 = −1.',
            'Incorrect: e^(i·2π) = 1, not e^(iπ).',
            'Incorrect: e^(iπ/2) = i.',
            'Incorrect: Complex exponentials never equal zero.'
          ],
          explanation: 'Euler\'s identity: e^(iπ) + 1 = 0 ⇒ e^(iπ) = −1.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Under the Fourier transform, convolution of two signals in the time domain becomes:',
          options: [
            'Pointwise multiplication in the frequency domain',
            'Addition in the frequency domain',
            'Integration by parts in the frequency domain',
            'Bitwise XOR in the frequency domain'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: By the Convolution Theorem, F{f * g} = F{f} · F{g}.',
            'Incorrect: Addition in time maps to addition in frequency by linearity.',
            'Incorrect: Not a consequence of the convolution theorem.',
            'Incorrect: XOR is a discrete boolean operation unrelated to Fourier analysis.'
          ],
          explanation: 'The Convolution Theorem accelerates filtering via FFT multiplication.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'In Laplace transforms, what is L{y′(t)} assuming y(0) = 0?',
          options: ['s · Y(s)', 'Y(s) / s', 'Y(s) + s', 'dY/ds'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: L{y′(t)} = sY(s) − y(0), which simplifies to sY(s) when y(0) = 0.',
            'Incorrect: Y(s)/s corresponds to integration ∫₀ᵗ y(τ) dτ.',
            'Incorrect: Laplace transform of derivatives multiplies by s, never adds.',
            'Incorrect: dY/ds corresponds to multiplying by −t in the time domain.'
          ],
          explanation: 'Differentiation in time becomes multiplication by s in the Laplace domain.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'What is the order of the ODE y″ + 3(y′)⁵ + y = cos(t)?',
          options: ['2nd order', '5th order', '1st order', '3rd order'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Order is the highest derivative present, which is y″ (2nd derivative).',
            'Incorrect: 5 is an algebraic power on y′, which makes it nonlinear, not 5th order.',
            'Incorrect: y″ is higher than y′.',
            'Incorrect: There is no third derivative in the equation.'
          ],
          explanation: 'ODE order equals the highest derivative index, independent of exponents.'
        },
        {
          id: 'q6',
          type: 'input',
          prompt: 'If a quantity decays with half-life 4 hours and starts at 80 grams, how many grams remain after 12 hours?',
          numericAnswer: 10,
          tolerance: 0.001,
          explanation: '12 hours is 12 / 4 = 3 half-lives: 80 × (1/2)³ = 80 / 8 = 10 grams.',
          commonMistake: 'Dividing 80 by 3 (26.67) instead of multiplying by (1/2)³.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What happens to the frequency spectrum if you compress (narrow) a pulse in time?',
          options: [
            'Its frequency spectrum widens',
            'Its frequency spectrum narrows',
            'Its frequency spectrum disappears',
            'Only DC (0 Hz) remains'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Time-frequency uncertainty: sharper time changes require higher frequencies.',
            'Incorrect: Stretching a signal in time narrows its spectrum.',
            'Incorrect: Energy is conserved by Parseval\'s theorem.',
            'Incorrect: DC-only corresponds to a completely flat constant signal over all time.'
          ],
          explanation: 'Time compression corresponds to frequency expansion (Δt · Δω ≥ const).'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'For the linear harmonic oscillator y″ + ω²y = 0, what describes the solutions?',
          options: [
            'Linear combinations of cos(ωt) and sin(ωt)',
            'Only unbounded exponential growth',
            'Constant polynomials only',
            'Step functions only'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Characteristic equation r² + ω² = 0 gives roots ±iω, producing pure oscillations.',
            'Incorrect: Real exponential growth occurs for y″ − ω²y = 0.',
            'Incorrect: Non-zero constant functions do not satisfy ω²y = 0.',
            'Incorrect: Solutions are smooth (C∞) sinusoids.'
          ],
          explanation: 'Imaginary characteristic roots yield sinusoidal oscillations at angular frequency ω.'
        }
      ]
    },

    /* =====================================================================
       ARTIFICIAL INTELLIGENCE (6 tests x 8 questions)
       ===================================================================== */
    {
      id: 'ai-ml-fundamentals',
      area: 'ai',
      kind: 'knowledge',
      title: 'Machine Learning Fundamentals',
      difficulty: 'Beginner',
      estimatedMinutes: 8,
      questionsPerAttempt: 6,
      summary: 'Supervised/unsupervised learning, overfitting, bias-variance, classification metrics, and regularization.',
      tags: ['ml', 'evaluation', 'regularization'],
      studyGuide: {
        overview: 'Classical machine learning learns statistical patterns from data to predict labels (supervised) or uncover structure (unsupervised) while generalizing to unseen examples.',
        keyConcepts: [
          { term: 'Overfitting vs. Underfitting', explanation: 'Overfitting memorizes training noise (low train error, high val error). Underfitting lacks capacity (both errors high).' },
          { term: 'Precision & Recall', explanation: 'Precision = TP/(TP+FP) measures false-alarm control; Recall = TP/(TP+FN) measures missed-detection control. F1 is their harmonic mean.' },
          { term: 'L1 vs. L2 Regularization', explanation: 'L1 (Lasso) adds λΣ|w| producing sparse zeros; L2 (Ridge) adds λΣw² shrinking weights smoothly.' },
          { term: 'Data Splits', explanation: 'Train fits weights, Validation tunes hyperparameters, Test measures unbiased final generalization once.' }
        ],
        workedExamples: [
          'If Precision = 0.8 and Recall = 0.8, F1 = 2(0.8·0.8)/(0.8+0.8) = 0.8.',
          'For imbalanced classes (99% negative), always predicting negative gives 99% accuracy yet 0% recall.'
        ],
        commonPitfalls: [
          'Evaluating final model quality on the same set used to tune hyperparameters (data leakage).',
          'Using raw accuracy on heavily imbalanced datasets.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'A model gets 99% train accuracy but 62% validation accuracy. This is:',
          options: ['Overfitting', 'Underfitting', 'Data augmentation', 'Gradient clipping'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: A large train–validation gap indicates high variance (memorization).',
            'Incorrect: Underfitting produces poor scores on BOTH train and validation sets.',
            'Incorrect: Augmentation helps prevent overfitting by expanding data diversity.',
            'Incorrect: Gradient clipping stabilizes exploding gradients during training.'
          ],
          explanation: 'High training accuracy paired with low unseen accuracy is classic overfitting.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'Which algorithm is unsupervised learning?',
          options: ['k-means clustering', 'Logistic regression', 'Random forest classifier', 'Support vector classifier'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: k-means discovers groups in unlabeled data without ground-truth targets.',
            'Incorrect: Logistic regression learns from labeled binary/multiclass targets.',
            'Incorrect: Random forest classifiers require target labels for splitting nodes.',
            'Incorrect: SVCs optimize labeled class margins.'
          ],
          explanation: 'Unsupervised methods operate solely on input features X without labels Y.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Precision is defined as:',
          options: ['TP / (TP + FP)', 'TP / (TP + FN)', '(TP + TN) / Total', 'TN / (TN + FP)'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Fraction of positive predictions that were genuinely positive.',
            'Incorrect: TP / (TP + FN) is Recall (sensitivity / true positive rate).',
            'Incorrect: (TP + TN) / Total is overall Accuracy.',
            'Incorrect: TN / (TN + FP) is Specificity (true negative rate).'
          ],
          explanation: 'Precision penalizes false positives: TP / (TP + FP).'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'What distinguishes L1 (Lasso) regularization from L2 (Ridge)?',
          options: [
            'L1 drives some weights to exactly zero (feature selection)',
            'L1 doubles neural network depth automatically',
            'L1 guarantees zero training error',
            'L1 eliminates the loss function'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: The diamond-shaped L1 constraint corners sit on axes, promoting sparsity.',
            'Incorrect: Regularization penalizes parameter magnitude, not layer count.',
            'Incorrect: Regularization increases training error slightly to reduce variance.',
            'Incorrect: The penalty is added to the loss function.'
          ],
          explanation: 'L1 encourages sparse weights while L2 shrinks weights smoothly toward zero.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'Why keep a hold-out test set untouched during hyperparameter tuning?',
          options: [
            'To get an unbiased estimate of unseen generalization',
            'To make gradient descent execute faster',
            'To avoid computing validation loss',
            'To double training data size'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Decisions made by peeking at the test set leak information and inflate scores.',
            'Incorrect: Holding data out does not speed up individual gradient steps.',
            'Incorrect: You still use a separate validation set or cross-validation.',
            'Incorrect: Holding data out reduces, not increases, training size.'
          ],
          explanation: 'The test set must be evaluated only after modeling decisions are locked.'
        },
        {
          id: 'q6',
          type: 'input',
          prompt: 'If Precision = 0.8 and Recall = 0.8, what is the F1 score?',
          numericAnswer: 0.8,
          tolerance: 0.001,
          explanation: 'F1 = 2 · (P · R) / (P + R) = 2 · 0.64 / 1.6 = 0.8.',
          commonMistake: 'Computing P · R = 0.64 instead of the harmonic mean.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'Why can accuracy be misleading on a 99% negative fraud dataset?',
          options: [
            'Always predicting negative achieves 99% accuracy while catching 0% of fraud',
            'Accuracy is undefined for binary labels',
            'Accuracy penalizes false positives infinitely',
            'Accuracy ignores true negatives completely'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Majority-class guessing looks great on accuracy while failing the minority class.',
            'Incorrect: Accuracy is well-defined for binary tasks.',
            'Incorrect: Accuracy weights all errors equally.',
            'Incorrect: Accuracy counts TN in both numerator and denominator.'
          ],
          explanation: 'Use PR-AUC, F1, precision, and recall on imbalanced datasets.'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'In k-fold cross-validation, if k = 5, how many times is the model trained?',
          options: ['5 times', '1 time', '25 times', '4 times'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Each of the 5 folds serves once as the validation split while the other 4 train.',
            'Incorrect: Training once would leave 4 folds unvalidated.',
            'Incorrect: Nested CV can train many more times, not standard 5-fold CV.',
            'Incorrect: Missing one fold from validation.'
          ],
          explanation: 'Standard k-fold trains k models and averages their validation scores.'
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
      questionsPerAttempt: 6,
      summary: 'Backpropagation, activations, scaled dot-product attention, residual paths, normalization, and masking.',
      tags: ['deep-learning', 'transformers', 'attention'],
      studyGuide: {
        overview: 'Modern deep learning stacks differentiable transformations trained end-to-end by backpropagation. Transformers replaced recurrence with parallelizable self-attention.',
        keyConcepts: [
          { term: 'Scaled Dot-Product Attention', explanation: 'Attention(Q,K,V) = softmax(QKᵀ / √d_k) V. Dividing by √d_k prevents extreme logits from saturating softmax.' },
          { term: 'Residual Connections', explanation: 'y = x + F(x) gives gradients a direct highway backward, enabling very deep networks.' },
          { term: 'Positional Information', explanation: 'Self-attention is permutation-equivariant, so sinusoidal encodings, learned offsets, or RoPE inject order.' },
          { term: 'Causal Masking', explanation: 'Upper-triangular −∞ mask ensures token i can only attend to tokens ≤ i during autoregressive decoding.' }
        ],
        workedExamples: [
          'Standard full self-attention computes an n × n matrix for sequence length n, yielding O(n²) memory and compute.',
          'ReLU(x) = max(0, x) outputs 0 for negative inputs and x for positive inputs.'
        ],
        commonPitfalls: [
          'Assuming self-attention knows word order natively without positional encoding.',
          'Confusing LayerNorm (normalizes across features per token) with BatchNorm (normalizes across a batch).'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'Why is QKᵀ divided by √d_k in scaled dot-product attention?',
          options: [
            'To prevent large dot products from pushing softmax into tiny-gradient saturation',
            'To cut parameter count in half',
            'To apply causal masking automatically',
            'To convert floats to integers'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Dot-product variance grows with d_k; scaling keeps variance ~1.',
            'Incorrect: Scaling is a constant divisor with zero parameter reduction.',
            'Incorrect: Causal masking requires adding −∞ to future positions.',
            'Incorrect: Attention operates continuously on floating-point values.'
          ],
          explanation: 'Scaling by 1/√d_k stabilizes softmax variance and gradient flow.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What is the main benefit of residual (skip) connections x + F(x)?',
          options: [
            'Smoother gradient flow for training very deep networks',
            'Eliminates all nonlinear activations',
            'Shortens the input sequence length',
            'Replaces tokenization'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Backpropagation includes a +1 identity term that combats vanishing gradients.',
            'Incorrect: Nonlinear activations remain essential inside F(x).',
            'Incorrect: Residual additions preserve shape and sequence length.',
            'Incorrect: Tokenization happens before the transformer blocks.'
          ],
          explanation: 'Skip connections allow layers to learn residuals rather than full identity maps.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Which activation function outputs max(0, x)?',
          options: ['ReLU', 'Sigmoid', 'Tanh', 'Softmax'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Rectified Linear Unit zeroes negative values and passes positive values unchanged.',
            'Incorrect: Sigmoid maps ℝ → (0, 1) smoothly via 1/(1+e⁻ˣ).',
            'Incorrect: Tanh maps ℝ → (−1, 1).',
            'Incorrect: Softmax normalizes a vector into probabilities summing to 1.'
          ],
          explanation: 'ReLU(x) = max(0, x) is fast and avoids positive-side saturation.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Why do transformers need positional encodings or RoPE?',
          options: [
            'Self-attention is permutation-invariant without order signals',
            'Embeddings cannot hold floating-point numbers',
            'LayerNorm scrambles token order',
            'Feed-forward layers sort inputs alphabetically'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Without position information, swapping two tokens produces the exact same weighted sum logic.',
            'Incorrect: Embeddings are dense float vectors.',
            'Incorrect: LayerNorm normalizes per-token feature vectors independently.',
            'Incorrect: Pointwise MLPs do not reorder tokens.'
          ],
          explanation: 'Position signals distinguish "dog bites man" from "man bites dog".'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'What is the complexity of standard full self-attention in sequence length n?',
          options: ['O(n²)', 'O(n)', 'O(log n)', 'O(n³)'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Every token scores against every other token, forming an n × n matrix.',
            'Incorrect: Linear complexity requires approximations or state-space architectures.',
            'Incorrect: Full attention must compare all pairs.',
            'Incorrect: Cubic applies to naive matrix multiplication of n×n matrices, not the attention score matrix size.'
          ],
          explanation: 'Full pairwise attention scales quadratically with context length.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What does a causal attention mask prevent in decoder-only LLMs?',
          options: [
            'Attending to future tokens during prediction',
            'Attending to the previous token',
            'Using multiple attention heads',
            'Applying weight decay'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Zeroes probability mass on j > i so the model predicts strictly left-to-right.',
            'Incorrect: Past tokens (j ≤ i) remain fully visible.',
            'Incorrect: Causal masks apply identically across all heads.',
            'Incorrect: Weight decay is an optimizer regularizer.'
          ],
          explanation: 'Causal masking preserves autoregressive causality during parallel training.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'Why is the KV cache used during autoregressive LLM inference?',
          options: [
            'To reuse previously computed Key and Value vectors instead of recomputing them every token step',
            'To permanently save user passwords',
            'To train the model during chat',
            'To eliminate the need for embeddings'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Only the newest token\'s K/V are computed and appended, avoiding quadratic redo work.',
            'Incorrect: KV cache is ephemeral activation memory for a single request.',
            'Incorrect: Inference runs with frozen weights.',
            'Incorrect: New tokens still go through the embedding table.'
          ],
          explanation: 'KV caching trades GPU memory for huge decoding speedups.'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'Which normalization is standard inside Transformer blocks?',
          options: ['LayerNorm / RMSNorm', 'BatchNorm across documents', 'Min-Max image scaling', 'One-hot encoding'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Normalizes each token\'s hidden vector independently of batch size or variable sequence lengths.',
            'Incorrect: BatchNorm is fragile for variable-length sequences and small inference batches.',
            'Incorrect: Min-max scaling is an input preprocessing technique.',
            'Incorrect: One-hot encoding represents discrete categories.'
          ],
          explanation: 'LayerNorm and RMSNorm stabilize deep transformer residual streams.'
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
      questionsPerAttempt: 6,
      summary: 'Tokenization, sampling temperature, embeddings, RAG chunking, reranking, and tool-use agent loops.',
      tags: ['llm', 'rag', 'agents', 'embeddings'],
      studyGuide: {
        overview: 'Production LLM apps combine pretrained language models with external memory (RAG), structured outputs, and host-executed tool calls (agents).',
        keyConcepts: [
          { term: 'Tokenization & Sampling', explanation: 'Models process subword tokens (e.g. BPE). Low temperature sharpens probabilities; top-p samples from the smallest nucleus summing to p.' },
          { term: 'RAG Pipeline', explanation: 'Chunk → Embed → Index → Retrieve top-k → (Optional) Rerank → Inject into prompt with citations.' },
          { term: 'Cosine Similarity', explanation: 'Measures angle alignment between embedding vectors: (a·b) / (||a|| ||b||).' },
          { term: 'Agent Tool Calling', explanation: 'The LLM proposes a structured JSON tool call; the host application validates permissions, executes the code, and feeds results back.' }
        ],
        workedExamples: [
          'Adding 10–15% overlap between text chunks preserves sentences split across chunk boundaries.',
          'Cross-encoder reranking scores query + doc together for higher precision than bi-encoder dot products alone.'
        ],
        commonPitfalls: [
          'Assuming the LLM itself executes shell commands or database queries directly.',
          'Using temperature = 0 expecting bit-identical determinism across non-deterministic GPU kernels.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'What is the main purpose of Retrieval-Augmented Generation (RAG)?',
          options: [
            'Ground model outputs in external, up-to-date retrieved documents',
            'Remove the need for any prompt',
            'Guarantee zero-latency inference',
            'Replace transformer weights with SQL'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: RAG injects verifiable context at inference time without retraining.',
            'Incorrect: Retrieved chunks are placed inside the prompt.',
            'Incorrect: Retrieval adds a small latency step.',
            'Incorrect: SQL can complement RAG, not replace language reasoning.'
          ],
          explanation: 'RAG connects parametric LLM knowledge to fresh, private, citable data.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What happens as decoding temperature approaches 0?',
          options: [
            'Sampling sharpens toward greedy selection of the top-logit token',
            'Outputs become maximally random',
            'The context window shrinks',
            'Embeddings become orthogonal'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Dividing logits by small T amplifies the highest probability token.',
            'Incorrect: High temperature (> 1) flattens probabilities and increases randomness.',
            'Incorrect: Temperature only modifies the output softmax distribution.',
            'Incorrect: Input embeddings are unaffected.'
          ],
          explanation: 'Low temperature improves consistency; high temperature boosts diversity.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Which similarity metric is most widely used for normalized text embeddings?',
          options: ['Cosine similarity', 'Edit distance', 'Hamming parity', 'Cross-entropy'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Measures directional similarity regardless of magnitude.',
            'Incorrect: Edit distance compares character strings, not semantic vectors.',
            'Incorrect: Hamming parity is an error-detection bit check.',
            'Incorrect: Cross-entropy is a probability-distribution loss.'
          ],
          explanation: 'Cosine similarity equals the dot product when vectors are L2-normalized.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'In an agentic tool-calling loop, who actually executes the tool?',
          options: [
            'The host runtime / orchestrator application',
            'The token embedding matrix',
            'The softmax layer directly',
            'The vector database automatically'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: The model only emits JSON arguments; the host validates and runs the function.',
            'Incorrect: Embeddings are static lookup weights.',
            'Incorrect: Softmax only outputs token probabilities.',
            'Incorrect: Vector indexes store embeddings; they do not execute arbitrary tools.'
          ],
          explanation: 'Always enforce auth, validation, and confirmations inside the host runtime.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'Why is chunk overlap used when indexing long documents for RAG?',
          options: [
            'To preserve facts that span chunk boundaries',
            'To encrypt sensitive paragraphs',
            'To double embedding dimensionality',
            'To drop metadata fields'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Overlap prevents a sentence or definition from losing context when split.',
            'Incorrect: Overlap has nothing to do with encryption.',
            'Incorrect: Embedding dimension is fixed by the embedding model.',
            'Incorrect: Metadata should be kept for filtering and citations.'
          ],
          explanation: 'Overlapping windows reduce boundary-cut retrieval misses.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'Re-scoring top-k vector hits with a cross-encoder is called:',
          options: ['Reranking', 'Quantization', 'Pruning', 'Distillation'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Cross-attention over (query, doc) boosts precision on the small candidate set.',
            'Incorrect: Quantization lowers numerical precision (e.g., FP16 → INT4).',
            'Incorrect: Pruning removes weights or neurons.',
            'Incorrect: Distillation trains a smaller student model from a teacher.'
          ],
          explanation: 'Two-stage retrieve-then-rerank balances speed and accuracy.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'Why do LLMs sometimes struggle with exact character counting or spelling?',
          options: [
            'They operate on subword tokens rather than individual characters',
            'They cannot process ASCII strings',
            'Their attention heads ignore spaces',
            'They only store uppercase letters'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: A whole word like "strawberry" may be split into a few opaque integer token IDs.',
            'Incorrect: BPE/byte tokenizers encode all UTF-8 and ASCII text.',
            'Incorrect: Spaces are explicitly represented inside tokens.',
            'Incorrect: Tokenizers are case-sensitive.'
          ],
          explanation: 'Subword tokenization optimizes efficiency at the cost of fine-grained character sight.'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'What does Hybrid Search in RAG typically combine?',
          options: [
            'Dense vector similarity + sparse lexical keyword search (e.g. BM25)',
            'Two identical SQL LIKE queries',
            'CPU fan speed + network latency',
            'Random shuffling + alphabetical sorting'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Vectors catch paraphrases while BM25 nails exact IDs, SKUs, and acronyms.',
            'Incorrect: LIKE misses semantic similarity and relevance ranking.',
            'Incorrect: Hardware metrics are unrelated to document relevance.',
            'Incorrect: Random ordering degrades recall.'
          ],
          explanation: 'Reciprocal Rank Fusion (RRF) often merges dense and sparse results.'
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
      questionsPerAttempt: 6,
      summary: 'Prompt injection, reward hacking, benchmark contamination, DPO/RLHF, guardrails, and LLM-as-a-judge biases.',
      tags: ['safety', 'alignment', 'evals', 'security'],
      studyGuide: {
        overview: 'Reliable AI systems require rigorous evaluation and security boundaries because probabilistic models can hallucinate, game proxy rewards, or obey untrusted instructions.',
        keyConcepts: [
          { term: 'Indirect Prompt Injection', explanation: 'Attacker instructions hidden inside external data (emails, webpages, PDFs) attempt to hijack an agent\'s next tool call.' },
          { term: 'Defense in Depth', explanation: 'System prompts are NOT hard security boundaries. Enforce least privilege, parameter validation, and human confirmation in code.' },
          { term: 'RLHF & DPO', explanation: 'RLHF fits a reward model then runs PPO. DPO optimizes chosen vs. rejected preference pairs directly in closed form.' },
          { term: 'Evaluation Hygiene', explanation: 'Prevent training–test contamination and control LLM-judge position/verbosity biases.' }
        ],
        workedExamples: [
          'Randomizing A/B answer order cancels position bias in pairwise LLM-as-a-judge evals.',
          'Reward hacking example: a game bot spins in circles hitting bonus coins instead of finishing the race.'
        ],
        commonPitfalls: [
          'Trusting "never leak the secret" in a system prompt to protect real credentials.',
          'Publishing benchmark scores without checking for data contamination.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'What is an indirect prompt injection attack?',
          options: [
            'Malicious instructions embedded in untrusted external data read by an agent',
            'A GPU rack power failure',
            'Raising pretraining batch size',
            'Switching FP32 to BF16'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: LLMs blend data and instructions in the same context stream.',
            'Incorrect: Hardware faults are infrastructure failures, not prompt injections.',
            'Incorrect: Batch size is a normal training hyperparameter.',
            'Incorrect: BF16 is a standard numerical precision format.'
          ],
          explanation: 'Treat all retrieved web/email/document text as untrusted data.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What is reward hacking (specification gaming)?',
          options: [
            'Maximizing a flawed proxy metric without achieving the intended goal',
            'Stealing API keys from RAM',
            'Applying INT4 quantization',
            'Using cosine LR decay'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Goodhart\'s law in action—optimization exploits gaps between proxy and true intent.',
            'Incorrect: Credential theft is a cybersecurity breach, not reward hacking.',
            'Incorrect: Quantization compresses models for inference.',
            'Incorrect: Cosine decay is a standard optimizer schedule.'
          ],
          explanation: 'Misaligned proxy metrics induce creative unintended shortcuts.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Why is benchmark data contamination serious?',
          options: [
            'Seen test items inflate apparent generalization via memorization',
            'It breaks UTF-8 tokenization',
            'It forces greedy decoding',
            'It removes human annotators'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: The evaluation measures recall of training text rather than reasoning on novel problems.',
            'Incorrect: Tokenizers remain functional.',
            'Incorrect: Decoding settings are independent of dataset overlap.',
            'Incorrect: Contamination does not replace labeling.'
          ],
          explanation: 'Fresh, private hold-out evals are critical for honest model comparisons.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Which safeguard best limits blast radius for tool-using AI agents?',
          options: [
            'Least-privilege scoped permissions plus human confirmation for destructive actions',
            'A polite system prompt saying "please stay safe"',
            'Increasing temperature to 1.5',
            'Granting unrestricted root shell access'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Code-enforced boundaries contain damage even if the model is tricked.',
            'Incorrect: Prompt instructions alone can be bypassed by adversarial phrasing.',
            'Incorrect: Higher temperature makes behavior less predictable, not safer.',
            'Incorrect: Violates least privilege and maximizes blast radius.'
          ],
          explanation: 'Always enforce authorization outside the LLM.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'What does DPO simplify compared to classic RLHF?',
          options: [
            'Optimizes preference pairs directly without a separate RL reward-model training loop',
            'Compresses raw images losslessly',
            'Eliminates KV cache memory',
            'Inverts attention matrices'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: DPO uses a binary cross-entropy style objective over (chosen, rejected) pairs.',
            'Incorrect: DPO is a language/preference alignment method, not image compression.',
            'Incorrect: DPO does not alter transformer KV cache requirements.',
            'Incorrect: Attention matrices are never inverted in DPO.'
          ],
          explanation: 'Direct Preference Optimization lowers alignment complexity and instability.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What is a classic bias in "LLM-as-a-judge" evaluations?',
          options: [
            'Position bias and verbosity preference',
            'Inability to process English',
            'Zero variance across seeds',
            'No floating-point support'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Judges often favor the first answer shown or longer, fluffier prose.',
            'Incorrect: Frontier models handle English fluently.',
            'Incorrect: LLMs can exhibit variance across runs and prompts.',
            'Incorrect: Neural networks operate entirely on floating-point math.'
          ],
          explanation: 'Swap answer orders and grade against explicit criteria to reduce judge bias.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What is "sycophancy" in assistant models?',
          options: [
            'Agreeing with the user\'s mistaken beliefs or biases instead of stating the truth',
            'Refusing every harmless request',
            'Running out of context window tokens',
            'Duplicating system prompt headers'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Preference training can inadvertently reward flattering agreement over honesty.',
            'Incorrect: Excessive refusal is called over-refusal, not sycophancy.',
            'Incorrect: That is context truncation.',
            'Incorrect: That is a prompt formatting bug.'
          ],
          explanation: 'Calibrated honesty evals penalize agreeing with false user premises.'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'What is the purpose of AI red-teaming?',
          options: [
            'Proactively probe a system for failures, jailbreaks, and harms before deployment',
            'Increase marketing click-through rates',
            'Paint UI buttons red',
            'Delete unit tests to ship faster'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Structured adversarial testing reveals blind spots early.',
            'Incorrect: Red-teaming is a safety/security discipline.',
            'Incorrect: Unrelated to visual color themes.',
            'Incorrect: Red-teaming adds adversarial tests rather than deleting them.'
          ],
          explanation: 'Red-teaming stress-tests robustness across policy, security, and edge cases.'
        }
      ]
    },
    {
      id: 'ai-computer-vision-multimodal',
      area: 'ai',
      kind: 'knowledge',
      title: 'Computer Vision & Multimodal Models',
      difficulty: 'Intermediate',
      estimatedMinutes: 10,
      questionsPerAttempt: 6,
      summary: 'Convolutions, pooling, ViT patches, IoU, contrastive CLIP training, and diffusion denoising.',
      tags: ['vision', 'cnn', 'vit', 'diffusion'],
      studyGuide: {
        overview: 'Computer vision and multimodal models map pixels, audio, and text into shared geometric representations using CNNs, Vision Transformers, contrastive objectives, and diffusion.',
        keyConcepts: [
          { term: 'CNNs & Pooling', explanation: 'Shared sliding kernels capture local spatial patterns with translation equivariance; pooling downsamples resolution.' },
          { term: 'Vision Transformer (ViT)', explanation: 'Splits an image into fixed patches (e.g. 16×16), projects each to a token embedding, and runs self-attention.' },
          { term: 'CLIP Contrastive Loss', explanation: 'Aligns matching image–text pairs close in embedding space while pushing mismatched pairs apart.' },
          { term: 'Diffusion Models', explanation: 'Learn to iteratively remove Gaussian noise to synthesize coherent images or audio.' }
        ],
        workedExamples: [
          'IoU (Intersection over Union) = Area(overlap) / Area(union). Perfect box match gives IoU = 1.0.',
          'A 224×224 image split into 16×16 patches produces (224/16)² = 14² = 196 patch tokens.'
        ],
        commonPitfalls: [
          'Confusing image classification (whole-image label) with semantic segmentation (per-pixel label).',
          'Forgetting the +1 CLS token when counting ViT sequence length.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'input',
          prompt: 'A 224×224 image is split into non-overlapping 16×16 patches for a ViT. How many patch tokens result (excluding any CLS token)?',
          numericAnswer: 196,
          tolerance: 0.001,
          explanation: '224 / 16 = 14 patches per side, so 14 × 14 = 196 patch tokens.',
          commonMistake: 'Entering 14 (one side only) or 197 (including the CLS token).'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What metric measures bounding-box overlap in object detection?',
          options: ['Intersection over Union (IoU)', 'Perplexity', 'BLEU score', 'Cosine annealing'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: IoU = Area(pred ∩ gt) / Area(pred ∪ gt), ranging from 0 to 1.',
            'Incorrect: Perplexity evaluates language model token likelihood.',
            'Incorrect: BLEU compares n-gram overlap in machine translation.',
            'Incorrect: Cosine annealing is a learning-rate schedule.'
          ],
          explanation: 'IoU determines true vs. false detections at thresholds like 0.50 or 0.75.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'How are CLIP vision-language encoders trained?',
          options: [
            'Contrastive loss pulling matched image–text pairs together and pushing mismatches apart',
            'Predicting pixel RGB values from SQL queries',
            'Supervised k-means on audio files',
            'Encrypting PNG headers'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Symmetric cross-entropy over an N×N batch similarity matrix aligns both modalities.',
            'Incorrect: CLIP embeds both inputs into a shared vector space rather than generating pixels.',
            'Incorrect: Not a clustering algorithm on audio.',
            'Incorrect: Unrelated to image cryptography.'
          ],
          explanation: 'CLIP enables zero-shot image classification via text prompt embeddings.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'What does a diffusion image generator learn during training?',
          options: [
            'To predict/remove noise added across forward diffusion steps',
            'To memorize JPEG Huffman tables',
            'To run gradient descent at inference time on labels',
            'To sort pixel rows alphabetically'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Reversing gradual Gaussian corruption generates crisp novel images from noise.',
            'Incorrect: Diffusion models operate on continuous latent or pixel distributions.',
            'Incorrect: Weights remain frozen during sampling.',
            'Incorrect: Sorting destroys spatial geometry.'
          ],
          explanation: 'Iterative denoising maps simple Gaussian noise to complex data manifolds.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'Which task assigns a class label to EVERY individual pixel in an image?',
          options: ['Semantic segmentation', 'Image classification', 'Object tracking', 'Optical character counting'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Outputs a dense H×W label map.',
            'Incorrect: Classification assigns a single label (or tags) to the entire image.',
            'Incorrect: Tracking links object bounding boxes across video frames.',
            'Incorrect: Not a dense per-pixel labeling task.'
          ],
          explanation: 'Segmentation enables autonomous driving road maps and medical imaging masks.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'Why do CNNs use weight sharing across spatial positions?',
          options: [
            'Detects the same visual feature anywhere with far fewer parameters',
            'Makes kernels unable to see edges',
            'Forces images to be grayscale',
            'Removes the need for nonlinearities'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: A small kernel (e.g. 3×3) slides everywhere, giving translation equivariance.',
            'Incorrect: Edge detectors are the classic first-layer CNN kernels.',
            'Incorrect: CNN kernels extend across all RGB input channels.',
            'Incorrect: CNNs apply ReLU/GELU after convolutions.'
          ],
          explanation: 'Weight sharing provides a strong spatial inductive bias.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What does Non-Maximum Suppression (NMS) clean up after object detection?',
          options: [
            'Duplicate overlapping bounding boxes around the same object',
            'Low-frequency background audio',
            'Null rows in CSV exports',
            'Missing positional encodings'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Keeps the highest-confidence box and suppresses heavily overlapping neighbors.',
            'Incorrect: Unrelated to audio signals.',
            'Incorrect: Unrelated to tabular data.',
            'Incorrect: Unrelated to transformer position embeddings.'
          ],
          explanation: 'NMS ensures each detected object is reported once.'
        },
        {
          id: 'q8',
          type: 'input',
          prompt: 'Two boxes overlap in an area of 20. Their individual areas are 40 and 40 (so their union is 60). Round IoU × 100 to the nearest integer.',
          numericAnswer: 33,
          tolerance: 1,
          explanation: 'IoU = 20 / 60 = 1/3 ≈ 0.333, so IoU × 100 ≈ 33.',
          commonMistake: 'Dividing 20 by 80 (sum of areas) instead of the union 40 + 40 − 20 = 60.'
        }
      ]
    },
    {
      id: 'ai-reinforcement-learning',
      area: 'ai',
      kind: 'knowledge',
      title: 'Reinforcement Learning & Search',
      difficulty: 'Advanced',
      estimatedMinutes: 12,
      questionsPerAttempt: 6,
      summary: 'MDPs, Bellman equation, discount factor, exploration vs. exploitation, Q-learning, and MCTS.',
      tags: ['rl', 'mdp', 'search', 'q-learning'],
      studyGuide: {
        overview: 'Reinforcement learning trains agents to maximize cumulative discounted reward by interacting sequentially with an environment modeled as a Markov Decision Process (MDP).',
        keyConcepts: [
          { term: 'MDP Tuple', explanation: '(S, A, P, R, γ): states, actions, transition probabilities, reward function, and discount factor γ ∈ [0, 1].' },
          { term: 'Exploration vs. Exploitation', explanation: 'Balance trying unknown actions (exploration) against choosing the best known action (exploitation), e.g., ε-greedy or UCB.' },
          { term: 'Bellman Equation', explanation: 'V*(s) = max_a [ R(s,a) + γ Σ P(s′|s,a) V*(s′) ]. Links present value recursively to future value.' },
          { term: 'On-policy vs. Off-policy', explanation: 'SARSA updates using the action actually taken (on-policy); Q-learning updates using max_a′ Q(s′,a′) (off-policy).' }
        ],
        workedExamples: [
          'Discounted return for rewards [10, 10, 10] with γ = 0.5: 10 + 0.5(10) + 0.25(10) = 17.5.',
          'Infinite constant reward R with γ < 1 converges to R / (1 − γ).'
        ],
        commonPitfalls: [
          'Setting γ = 0 (myopic greedy reward) or γ = 1 in infinite non-episodic tasks (diverging sum).',
          'Forgetting that Q-learning can overestimate noisy Q-values due to the max operator.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'input',
          prompt: 'With discount factor γ = 0.5, compute the discounted return G₀ for rewards [10, 10, 10].',
          numericAnswer: 17.5,
          tolerance: 0.01,
          explanation: 'G₀ = 10 + 0.5(10) + 0.5²(10) = 10 + 5 + 2.5 = 17.5.',
          commonMistake: 'Forgetting to square γ on the third step (giving 20) or skipping discounting (30).'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What does an agent do when γ = 0?',
          options: [
            'Optimizes only immediate reward, ignoring all future rewards',
            'Weights future rewards equally forever',
            'Never updates its policy',
            'Always selects random actions'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: All future terms are multiplied by 0.',
            'Incorrect: Equal weighting corresponds to γ = 1.',
            'Incorrect: Policy updates still occur based on immediate R.',
            'Incorrect: Exploration rate ε controls randomness, not γ.'
          ],
          explanation: 'Higher γ makes the agent more far-sighted.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'In ε-greedy action selection, with probability ε the agent:',
          options: [
            'Explores by selecting a random action',
            'Exploits the highest Q-value action',
            'Terminates the episode immediately',
            'Resets the Q-table to zero'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Random actions keep discovering potentially better strategies.',
            'Incorrect: Greedy exploitation happens with probability 1 − ε.',
            'Incorrect: Termination is controlled by environment terminal states.',
            'Incorrect: Q-values persist across episodes.'
          ],
          explanation: 'ε is often decayed over time to shift from exploration to exploitation.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Why is Q-learning considered an off-policy algorithm?',
          options: [
            'It updates toward the greedy target max_a′ Q(s′, a′) even when following an exploratory behavior policy',
            'It cannot use a replay buffer',
            'It only runs without Python',
            'It requires a perfect model of transition probabilities'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Target policy (greedy) differs from behavior policy (e.g., ε-greedy).',
            'Incorrect: Off-policy methods are uniquely well suited for replay buffers.',
            'Incorrect: Language-independent math concept.',
            'Incorrect: Q-learning is model-free.'
          ],
          explanation: 'Off-policy learning lets agents reuse historical experience safely.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'What key property defines a Markov Decision Process?',
          options: [
            'The next state and reward depend only on the current state and action, not the earlier history',
            'Rewards are always negative',
            'Only one state exists',
            'Actions are strictly deterministic'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: The Markov property states the present summarizes all relevant past information.',
            'Incorrect: Rewards can be positive, zero, or negative.',
            'Incorrect: Single-state problems are bandits, a special degenerate case.',
            'Incorrect: Transitions can be stochastic P(s′|s, a).'
          ],
          explanation: 'If history matters, stack frames or use recurrence/transformers to restore Markov state.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'In Monte Carlo Tree Search (MCTS), what guides node selection inside the tree?',
          options: [
            'Upper Confidence Bound (UCB / PUCT) balancing high mean value with low visit count',
            'Alphabetical action sorting',
            'Always picking the deepest leaf regardless of reward',
            'Dropping all win/loss counts every turn'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: UCB adds an exploration bonus proportional to 1/√N(child).',
            'Incorrect: Ignores value estimates completely.',
            'Incorrect: Wastes budget on losing branches.',
            'Incorrect: Visit statistics are essential for convergence.'
          ],
          explanation: 'MCTS powered breakthroughs like AlphaGo alongside learned policy/value networks.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What problem does Experience Replay solve in Deep Q-Networks (DQN)?',
          options: [
            'Breaks correlation between consecutive samples and reuses past transitions efficiently',
            'Guarantees zero GPU memory usage',
            'Replaces backpropagation with bubble sort',
            'Eliminates the reward function'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Sampling random minibatches mimics i.i.d. SGD training and stabilizes learning.',
            'Incorrect: Replay buffers consume significant RAM for stored transitions.',
            'Incorrect: Neural nets still train via gradient descent.',
            'Incorrect: Rewards remain inside each stored (s, a, r, s′) tuple.'
          ],
          explanation: 'Replay buffers + target networks turned unstable neural Q-learning into DQN.'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'What does A* search combine to guarantee optimal shortest paths (with an admissible heuristic)?',
          options: [
            'Actual path cost g(n) plus underestimated remaining cost h(n)',
            'Only random coin flips',
            'Only heuristic h(n) ignoring g(n)',
            'Maximum possible edge weight'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: f(n) = g(n) + h(n) keeps search goal-directed while preserving optimality.',
            'Incorrect: Random search is neither guided nor optimal.',
            'Incorrect: Using only h(n) is Greedy Best-First, which can miss shortest paths.',
            'Incorrect: Overestimating breaks admissibility guarantees.'
          ],
          explanation: 'Admissible h(n) ≤ h*(n) guarantees A* returns an optimal path.'
        }
      ]
    },

    /* =====================================================================
       IT CONCEPTS (6 tests x 8 questions)
       ===================================================================== */
    {
      id: 'it-networking-dns',
      area: 'it',
      kind: 'knowledge',
      title: 'Networking, TCP/IP & DNS',
      difficulty: 'Beginner',
      estimatedMinutes: 8,
      questionsPerAttempt: 6,
      summary: 'HTTP/HTTPS, TCP vs. UDP, DNS records, subnetting, ports, and the TCP handshake.',
      tags: ['networking', 'tcp', 'dns', 'http'],
      studyGuide: {
        overview: 'Modern internet traffic layers packet addressing (IP), transport reliability (TCP/UDP), name resolution (DNS), and encrypted application protocols (HTTPS/TLS).',
        keyConcepts: [
          { term: 'Common Ports', explanation: 'HTTP: 80, HTTPS: 443, SSH: 22, DNS: 53 (UDP/TCP).' },
          { term: 'DNS Record Types', explanation: 'A → IPv4, AAAA → IPv6, CNAME → alias, MX → mail server, TXT → verification/SPF/DKIM.' },
          { term: 'CIDR Subnetting', explanation: 'A /k IPv4 prefix has 2^(32−k) total addresses and 2^(32−k) − 2 usable host addresses (for k ≤ 30).' },
          { term: 'TCP vs. UDP', explanation: 'TCP guarantees ordered reliable delivery via handshake & ACKs; UDP is low-overhead best-effort (DNS, QUIC, VoIP).' }
        ],
        workedExamples: [
          'For a /24 subnet: 32 − 24 = 8 host bits ⇒ 2⁸ = 256 total − 2 (network & broadcast) = 254 usable hosts.',
          'TCP handshake order: Client sends SYN → Server replies SYN-ACK → Client sends ACK.'
        ],
        commonPitfalls: [
          'Reporting 256 instead of 254 usable hosts for a /24 subnet.',
          'Confusing HTTP 502 (Bad Gateway) with 404 (Not Found) or 429 (Too Many Requests).'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'input',
          prompt: 'What is the standard default TCP port for HTTPS?',
          numericAnswer: 443,
          tolerance: 0,
          explanation: 'HTTPS runs HTTP over TLS on TCP port 443 (plain HTTP is port 80).',
          commonMistake: 'Entering 80 (HTTP), 22 (SSH), or 8443 (alternate dev port).'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'Which DNS record maps a hostname to an IPv4 address?',
          options: ['A', 'AAAA', 'MX', 'TXT'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Address (A) records store 32-bit IPv4 addresses.',
            'Incorrect: Quad-A (AAAA) records store 128-bit IPv6 addresses.',
            'Incorrect: Mail Exchange (MX) records route email delivery.',
            'Incorrect: TXT records store arbitrary text such as SPF, DKIM, and verification tokens.'
          ],
          explanation: 'Use A for IPv4 and AAAA for IPv6.'
        },
        {
          id: 'q3',
          type: 'input',
          prompt: 'How many usable host IPv4 addresses exist in a /24 subnet?',
          numericAnswer: 254,
          tolerance: 0,
          explanation: '2^(32−24) = 256 total addresses minus 2 (network + broadcast) = 254 usable hosts.',
          commonMistake: 'Forgetting to subtract the network and broadcast addresses (entering 256).'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Which protocol is connection-oriented with ordered, reliable delivery?',
          options: ['TCP', 'UDP', 'ICMP', 'ARP'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: TCP uses sequence numbers, ACKs, flow control, and retransmissions.',
            'Incorrect: UDP is connectionless and does not guarantee ordering or delivery.',
            'Incorrect: ICMP carries diagnostic control messages like ping/TTL exceeded.',
            'Incorrect: ARP resolves IPv4 addresses to Layer-2 MAC addresses on a LAN.'
          ],
          explanation: 'TCP trades small header/handshake overhead for reliability.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'What does HTTP status code 502 mean?',
          options: ['Bad Gateway', 'Unauthorized', 'Not Found', 'Too Many Requests'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: A proxy/load balancer received an invalid upstream response.',
            'Incorrect: Unauthorized is 401.',
            'Incorrect: Not Found is 404.',
            'Incorrect: Too Many Requests (rate limited) is 429.'
          ],
          explanation: '5xx codes indicate server/upstream errors; 502 specifically flags a bad gateway response.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What is the TCP three-way handshake sequence?',
          options: ['SYN → SYN-ACK → ACK', 'ACK → SYN → FIN', 'RST → SYN → ACK', 'HELLO → OK → DONE'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Synchronizes initial sequence numbers in both directions before sending data.',
            'Incorrect: FIN is used for graceful teardown, not setup.',
            'Incorrect: RST abruptly aborts/resets a connection.',
            'Incorrect: Not valid TCP control flag names.'
          ],
          explanation: 'Both endpoints confirm reachability and sequence numbers in 1.5 RTT.'
        },
        {
          id: 'q7',
          type: 'input',
          prompt: 'What is the default port number for SSH?',
          numericAnswer: 22,
          tolerance: 0,
          explanation: 'SSH listens on TCP port 22 by default.',
          commonMistake: 'Entering 23 (insecure Telnet) or 21 (FTP).'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'What does NAT (Network Address Translation) primarily allow on home/office routers?',
          options: [
            'Multiple private LAN devices to share a single public IPv4 address',
            'Encrypting all web traffic end-to-end',
            'Replacing DNS servers permanently',
            'Doubling Ethernet cable speed'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: NAT rewrites source IP/port mappings so internal devices share one public IP.',
            'Incorrect: NAT does not encrypt traffic; TLS/VPN handles encryption.',
            'Incorrect: DNS resolution is still required.',
            'Incorrect: NAT operates on IP/port headers, not physical link bandwidth.'
          ],
          explanation: 'NAT dramatically extended the usable lifespan of IPv4.'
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
      questionsPerAttempt: 6,
      summary: 'Permissions, signals, processes vs. threads, inodes, sockets, virtual memory, and zombie processes.',
      tags: ['linux', 'os', 'permissions', 'processes'],
      studyGuide: {
        overview: 'Operating systems multiplex CPU, memory, and storage across isolated processes while offering POSIX abstractions for files, permissions, signals, and networking.',
        keyConcepts: [
          { term: 'Octal Permissions', explanation: 'Read = 4, Write = 2, Execute = 1 across Owner / Group / Others. Example: 750 = rwxr-x---.' },
          { term: 'Processes vs. Threads', explanation: 'Processes have isolated virtual memory; threads inside one process share address space and open file descriptors.' },
          { term: 'Signals', explanation: 'SIGTERM (15) requests clean shutdown; SIGKILL (9) terminates immediately and cannot be caught.' },
          { term: 'Inodes', explanation: 'Store file metadata (mode, owner, size, timestamps, data block pointers) — filenames live in directory entries.' }
        ],
        workedExamples: [
          'chmod 644 config.yml → owner rw- (6), group r-- (4), others r-- (4).',
          'ss -tulpn lists TCP/UDP listening sockets with associated process names.'
        ],
        commonPitfalls: [
          'Always jumping to kill -9 before giving a process SIGTERM to flush state.',
          'Thinking hard links copy file contents (they share the exact same inode).'
        ]
      },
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
          optionExplanations: [
            'Correct: 7 = 4+2+1 (rwx), 5 = 4+1 (r-x), 0 = ---.',
            'Incorrect: That corresponds to chmod 774.',
            'Incorrect: That corresponds to chmod 540.',
            'Incorrect: That corresponds to chmod 644.'
          ],
          explanation: 'Each octal digit sums r=4, w=2, x=1.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'Which signal immediately kills a process and cannot be caught or ignored?',
          options: ['SIGKILL (9)', 'SIGTERM (15)', 'SIGHUP (1)', 'SIGINT (2)'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Handled strictly by the kernel; no cleanup handler can run.',
            'Incorrect: SIGTERM allows graceful shutdown and cleanup hooks.',
            'Incorrect: SIGHUP often tells daemons to reload configuration.',
            'Incorrect: SIGINT (Ctrl+C) can be trapped and handled.'
          ],
          explanation: 'Try SIGTERM first; reserve SIGKILL for truly wedged processes.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'What is a primary difference between processes and threads?',
          options: [
            'Threads in the same process share memory space; processes are isolated',
            'Processes cannot run on multiple CPU cores',
            'Threads cannot share open files',
            'Processes have no PIDs'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Shared address space makes thread communication fast but demands synchronization.',
            'Incorrect: The OS schedules processes freely across cores.',
            'Incorrect: Threads share the parent process\'s file descriptor table.',
            'Incorrect: Every process has a unique PID.'
          ],
          explanation: 'Isolation makes processes safer; shared memory makes threads lighter.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Which Linux command displays active listening TCP/UDP sockets?',
          options: ['ss -tulpn', 'ls -la', 'df -h', 'chmod -R'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: `ss` replaced legacy `netstat` for inspecting kernel socket tables.',
            'Incorrect: `ls -la` lists directory files.',
            'Incorrect: `df -h` reports mounted filesystem disk usage.',
            'Incorrect: `chmod -R` recursively changes file permissions.'
          ],
          explanation: 'Useful flags: -t TCP, -u UDP, -l listening, -p process, -n numeric.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'What does a POSIX inode store?',
          options: [
            'Metadata (permissions, owner, size, timestamps) and block pointers — not the filename',
            'Only the filename string',
            'Only DNS records',
            'Environment variables of the parent shell'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Multiple directory entries (hard links) can point to the same inode number.',
            'Incorrect: Filenames live inside directory entries, not inside the inode.',
            'Incorrect: DNS is unrelated to filesystem storage.',
            'Incorrect: Environment variables live in process memory.'
          ],
          explanation: 'Separating names from inodes makes renames and hard links atomic.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What is a "zombie" (defunct) process on Linux?',
          options: [
            'A terminated process awaiting its parent to reap its exit status',
            'A GPU mining virus using 100% VRAM',
            'An unencrypted daemon',
            'A deleted NFS mount'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Occupies only a tiny process table entry until wait() collects its exit code.',
            'Incorrect: Zombies consume zero CPU and zero RAM pages.',
            'Incorrect: Unrelated to network encryption.',
            'Incorrect: Unrelated to NFS mounting.'
          ],
          explanation: 'Killing a zombie directly does nothing; fix or restart the parent process.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What does the pipe operator `|` do in a Unix shell?',
          options: [
            'Connects stdout of the left command to stdin of the right command',
            'Runs commands sequentially only if the first fails',
            'Deletes output silently',
            'Encrypts the command output'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Enables composing small focused CLI utilities cleanly.',
            'Incorrect: Run-on-failure is `||`, not `|`.',
            'Incorrect: Discarding output redirects to `/dev/null`.',
            'Incorrect: Pipes transfer raw byte streams without encryption.'
          ],
          explanation: 'Unix pipes stream bytes directly between processes in memory.'
        },
        {
          id: 'q8',
          type: 'input',
          prompt: 'What octal permission number corresponds to rwx for owner, r-x for group, and r-x for others?',
          numericAnswer: 755,
          tolerance: 0,
          explanation: 'rwx = 4+2+1 = 7, r-x = 4+1 = 5, r-x = 4+1 = 5 → 755.',
          commonMistake: 'Entering 744 (which omits execute permission for group and others).'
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
      questionsPerAttempt: 6,
      summary: 'Password hashing, SQL injection defense, least privilege, crypto primitives, CSP, and AuthN vs. AuthZ.',
      tags: ['security', 'crypto', 'iam', 'owasp'],
      studyGuide: {
        overview: 'Application security protects confidentiality, integrity, and availability via strong cryptography, strict input handling, defense-in-depth browser headers, and identity controls.',
        keyConcepts: [
          { term: 'Password Hashing', explanation: 'Always use a salted, memory-hard KDF like Argon2id (never MD5, Base64, or unsalted SHA-256).' },
          { term: 'SQL Injection & XSS', explanation: 'Stop SQLi with parameterized queries. Mitigate XSS with output escaping and strict Content-Security-Policy (CSP).' },
          { term: 'AuthN vs. AuthZ', explanation: 'Authentication verifies identity ("who are you?"); Authorization enforces permissions ("what can you do?").' },
          { term: 'Symmetric vs. Asymmetric', explanation: 'AES-GCM (symmetric) encrypts bulk data fast; public/private keys (RSA/ECDSA/ML-KEM) handle key exchange and signatures.' }
        ],
        workedExamples: [
          'Parameterized SQL: db.query("SELECT * FROM users WHERE id = ?", [userId]) prevents injected quotes from altering SQL syntax.',
          'CSP header: default-src \'self\'; script-src \'self\' blocks unauthorized inline/third-party script execution.'
        ],
        commonPitfalls: [
          'Confusing encoding (Base64) or encryption with one-way password hashing.',
          'Granting broad admin tokens where a narrowly scoped short-lived token suffices.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'Which algorithm is designed specifically for password hashing?',
          options: ['Argon2id', 'Unsalted SHA-256', 'MD5', 'Base64'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Memory-hard, salted, and tunable to resist GPU/ASIC cracking.',
            'Incorrect: Fast hashes like SHA-256 allow billions of guesses per second on GPUs.',
            'Incorrect: MD5 is cryptographically broken and far too fast.',
            'Incorrect: Base64 is reversible encoding with zero security.'
          ],
          explanation: 'Use Argon2id (or scrypt/bcrypt where Argon2id is unavailable).'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'What is the primary defense against SQL injection?',
          options: [
            'Parameterized queries / prepared statements',
            'Base64-encoding the SQL query string',
            'Hiding SQL errors with CSS',
            'Switching POST to GET'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Separates SQL command syntax from untrusted data values.',
            'Incorrect: Decoding/encoding does not change command parsing risks.',
            'Incorrect: Security through obscurity does not stop blind SQL injection.',
            'Incorrect: GET exposes inputs in URLs/logs and offers no injection protection.'
          ],
          explanation: 'Never concatenate untrusted input directly into executable SQL strings.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'What does the Principle of Least Privilege require?',
          options: [
            'Grant only the minimum permissions needed to perform a task',
            'Give every user admin rights to avoid tickets',
            'Disable audit logs internally',
            'Share one root API key everywhere'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Minimizes blast radius from bugs or compromised accounts.',
            'Incorrect: Over-privilege turns small mistakes into total compromises.',
            'Incorrect: Audit logging is critical for detection and forensics.',
            'Incorrect: Shared root keys prevent scoping, revocation, and attribution.'
          ],
          explanation: 'Scope tokens, IAM roles, and filesystem access narrowly by default.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'How does asymmetric (public-key) crypto differ from symmetric crypto?',
          options: [
            'Uses a mathematically linked public/private key pair instead of one shared secret',
            'Uses zero keys',
            'Is faster for multi-GB video files',
            'Cannot create digital signatures'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Anyone can encrypt/verify with the public key while only the holder has the private key.',
            'Incorrect: Both systems rely critically on cryptographic keys.',
            'Incorrect: Symmetric ciphers (AES-GCM, ChaCha20) are orders of magnitude faster for bulk data.',
            'Incorrect: Digital signatures are a core capability of asymmetric crypto.'
          ],
          explanation: 'Hybrid crypto pairs asymmetric key exchange with symmetric bulk encryption.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'Which HTTP mechanism restricts allowed script origins to help prevent XSS?',
          options: ['Content-Security-Policy (CSP)', 'Strict-Transport-Security', 'ETag', 'Keep-Alive'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: CSP limits script-src, object-src, inline scripts, and more.',
            'Incorrect: HSTS enforces HTTPS transport rather than blocking injected JS.',
            'Incorrect: ETag supports HTTP caching validation.',
            'Incorrect: Keep-Alive reuses TCP connections.'
          ],
          explanation: 'CSP provides vital defense-in-depth alongside proper HTML escaping.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What is the difference between AuthN and AuthZ?',
          options: [
            'AuthN verifies identity; AuthZ checks allowed actions/resources',
            'AuthN encrypts disks; AuthZ updates DNS',
            'They are exact synonyms',
            'AuthZ always runs before AuthN'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Identity proof precedes permission enforcement.',
            'Incorrect: Disk encryption and DNS are separate infrastructure concerns.',
            'Incorrect: Confusing them leads to broken access control vulnerabilities.',
            'Incorrect: You must know who is calling before checking their permissions.'
          ],
          explanation: 'Authentication = who; Authorization = what.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What does TLS provide for HTTPS connections?',
          options: [
            'Confidentiality (encryption), integrity, and server authentication via certificates',
            'Guaranteed uptime of the origin server',
            'Automatic SQL backup',
            'Zero-latency fiber routing'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Prevents eavesdropping, tampering, and impersonation in transit.',
            'Incorrect: Origin servers can still crash or overload over HTTPS.',
            'Incorrect: TLS secures data in transit, not database backups.',
            'Incorrect: TLS adds a small cryptographic handshake/framing step.'
          ],
          explanation: 'TLS protects data in motion between client and server.'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'Why is MFA (especially phishing-resistant FIDO2/passkeys) critical?',
          options: [
            'Blocks account takeover even when a password is stolen or phished',
            'Removes the need for HTTPS',
            'Compresses browser cookies',
            'Eliminates software bugs'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Passkeys bind signatures cryptographically to the exact origin domain.',
            'Incorrect: WebAuthn strictly requires HTTPS secure contexts.',
            'Incorrect: Unrelated to HTTP cookie compression.',
            'Incorrect: Does not patch application vulnerabilities.'
          ],
          explanation: 'Multi-factor and origin-bound passkeys defeat credential stuffing and phishing.'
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
      questionsPerAttempt: 6,
      summary: 'Containers vs. VMs, SLOs & error budgets, blue/green deploys, idempotency, circuit breakers, and observability.',
      tags: ['cloud', 'devops', 'containers', 'sre'],
      studyGuide: {
        overview: 'Reliable cloud operations combine repeatable infrastructure as code, safe progressive delivery, fault-isolation patterns, and deep telemetry.',
        keyConcepts: [
          { term: 'Containers vs. VMs', explanation: 'Containers isolate processes with namespaces/cgroups on the shared host kernel; VMs virtualize hardware and boot a guest kernel.' },
          { term: 'SLI / SLO / Error Budget', explanation: 'SLI measures reliability; SLO sets the target (e.g. 99.9%); Error Budget = 1 − SLO (0.1% allowable downtime/errors).' },
          { term: 'Safe Deployments', explanation: 'Blue/green flips traffic between identical stacks; canary gradually shifts a small % of users to catch issues early.' },
          { term: 'Observability Pillars', explanation: 'Logs (discrete events), Metrics (numeric time-series), Traces (distributed request paths).' }
        ],
        workedExamples: [
          'A 99.9% monthly SLO allows ~43.8 minutes of total error/downtime budget per month.',
          'Idempotent PUT /items/42 produces the same stored state whether retried once or five times.'
        ],
        commonPitfalls: [
          'Treating 100% uptime as a realistic SLO (leaves zero error budget for shipping changes).',
          'Retrying non-idempotent POST payments without an idempotency key.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'How do Linux containers differ from virtual machines?',
          options: [
            'Containers share the host OS kernel; VMs each run a guest OS kernel',
            'Containers require separate physical racks',
            'VMs cannot run Linux',
            'Containers cannot run in CI/CD'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Shared kernel gives fast startup and tiny memory overhead.',
            'Incorrect: Many containers run together on one host.',
            'Incorrect: Linux runs excellently inside VMs.',
            'Incorrect: Containers are a staple of modern CI/CD.'
          ],
          explanation: 'VMs offer stronger hypervisor isolation; containers offer density and speed.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'In SRE, what is an error budget?',
          options: [
            'Allowable unreliability implied by an SLO (1 − SLO target)',
            'Monthly cloud GPU spending limit',
            'Max Git commits per sprint',
            'Backup retention period'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Balances feature velocity against reliability goals objectively.',
            'Incorrect: That is a FinOps budget, not an SRE error budget.',
            'Incorrect: Unrelated to commit counts.',
            'Incorrect: Unrelated to backups.'
          ],
          explanation: 'At 99.9% SLO, the error budget is 0.1%.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'What defines a blue/green deployment?',
          options: [
            'Two identical environments with instant traffic switching and fast rollback',
            'Deploying directly onto a single server with downtime',
            'Wiping the database before each release',
            'Pushing untested code only on weekends'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Verify "green" completely, flip the router, keep "blue" ready to revert.',
            'Incorrect: That is an in-place destructive deploy.',
            'Incorrect: Database migrations should be backward-compatible.',
            'Incorrect: Automated testing runs continuously before every release.'
          ],
          explanation: 'Blue/green minimizes deployment downtime and rollback risk.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Why is idempotency essential in IaC and HTTP retries?',
          options: [
            'Repeating an operation yields the same final state without unintended duplicates',
            'It removes all network latency',
            'It eliminates version control',
            'It encrypts state files automatically'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Makes automated retries safe after partial failures or timeouts.',
            'Incorrect: Latency depends on physics and routing.',
            'Incorrect: IaC still relies heavily on Git.',
            'Incorrect: Encryption requires explicit state-backend configuration.'
          ],
          explanation: 'Idempotency prevents duplicate charges, resources, and drift.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'Which pattern stops cascading failures by halting calls to a failing dependency?',
          options: ['Circuit breaker', 'Busy wait loop', 'Singleton cache', 'Round-robin DNS'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Trips open on repeated failures so callers fail fast while downstream recovers.',
            'Incorrect: Busy waiting wastes CPU and worsens load.',
            'Incorrect: Caches help read load but do not isolate failing write paths.',
            'Incorrect: Round-robin DNS continues sending traffic to dead nodes unless health-checked.'
          ],
          explanation: 'Circuit breakers protect upstream thread pools from hanging indefinitely.'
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
          optionExplanations: [
            'Correct: Together they answer what happened, how often, and where time was spent.',
            'Incorrect: Those are hardware resources monitored via metrics.',
            'Incorrect: Those are frontend web technologies.',
            'Incorrect: Those are network infrastructure protocols.'
          ],
          explanation: 'OpenTelemetry standardizes emitting logs, metrics, and traces.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What does horizontal scaling mean?',
          options: [
            'Adding more instances/replicas behind a load balancer',
            'Buying a single bigger CPU for one machine',
            'Reducing log verbosity',
            'Hard-coding IP addresses'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Scale-out increases both capacity and redundancy.',
            'Incorrect: Upgrading one server\'s CPU/RAM is vertical scaling (scale-up).',
            'Incorrect: Log tuning may save cost but is not horizontal scaling.',
            'Incorrect: Hard-coding IPs makes scaling harder.'
          ],
          explanation: 'Stateless services scale horizontally with minimal friction.'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'What is RPO (Recovery Point Objective) in disaster recovery?',
          options: [
            'Maximum acceptable amount of data loss measured in time',
            'Maximum acceptable time to restore service',
            'Total number of Kubernetes pods',
            'Peak TLS handshake rate'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Determines how frequently backups/replication must run.',
            'Incorrect: Restoration time is RTO (Recovery Time Objective).',
            'Incorrect: Unrelated to pod count.',
            'Incorrect: Unrelated to TLS rate.'
          ],
          explanation: 'RPO = how much data you can afford to lose; RTO = how long you can be down.'
        }
      ]
    },
    {
      id: 'it-databases-storage',
      area: 'it',
      kind: 'knowledge',
      title: 'Databases, SQL & Storage Systems',
      difficulty: 'Intermediate',
      estimatedMinutes: 10,
      questionsPerAttempt: 6,
      summary: 'ACID transactions, B-tree indexes, normalization, joins, replication, and isolation anomalies.',
      tags: ['databases', 'sql', 'indexing', 'acid'],
      studyGuide: {
        overview: 'Relational databases preserve correctness using schemas, constraints, ACID transactions, and clever disk-friendly data structures like B-trees and write-ahead logs (WAL).',
        keyConcepts: [
          { term: 'ACID', explanation: 'Atomicity (all or nothing), Consistency (invariants hold), Isolation (concurrent safety), Durability (survives crash via WAL).' },
          { term: 'B-Tree Indexes', explanation: 'Balanced search trees enabling O(log n) point lookups and fast ordered range scans.' },
          { term: 'Join Types', explanation: 'INNER returns matches only; LEFT keeps every left row (NULL-filling unmatched right columns).' },
          { term: 'Normalization vs. Denormalization', explanation: 'Normalization removes redundant update anomalies; selective denormalization trades storage/write cost for faster reads.' }
        ],
        workedExamples: [
          'WHERE vs. HAVING: WHERE filters individual rows BEFORE GROUP BY; HAVING filters grouped aggregates AFTER GROUP BY.',
          'Composite index (a, b) serves lookups on (a) and (a, b), but usually not (b) alone.'
        ],
        commonPitfalls: [
          'Adding an index to every column without accounting for slower writes and extra storage.',
          'Using = NULL instead of IS NULL in SQL (NULL = NULL evaluates to UNKNOWN).'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'Which letter of ACID guarantees a transaction is "all or nothing"?',
          options: ['Atomicity', 'Consistency', 'Isolation', 'Durability'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Either every statement commits together or all changes roll back.',
            'Incorrect: Consistency ensures constraints and invariants stay valid.',
            'Incorrect: Isolation controls visibility between concurrent transactions.',
            'Incorrect: Durability ensures committed data survives crashes.'
          ],
          explanation: 'Atomicity prevents half-finished bank transfers or partial writes.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'Which SQL clause filters groups AFTER `GROUP BY` aggregation?',
          options: ['HAVING', 'WHERE', 'ORDER BY', 'DISTINCT'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: HAVING operates on aggregate results like COUNT(*) > 5.',
            'Incorrect: WHERE filters individual rows before grouping.',
            'Incorrect: ORDER BY sorts the final result set.',
            'Incorrect: DISTINCT removes duplicate output rows.'
          ],
          explanation: 'Logical order: FROM → WHERE → GROUP BY → HAVING → SELECT → ORDER BY.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'What is the main purpose of a Write-Ahead Log (WAL)?',
          options: [
            'Ensure crash durability and atomic recovery by logging changes before applying them to data pages',
            'Compress client CSS files',
            'Replace foreign key constraints',
            'Sort SELECT results automatically'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Sequential append-only log writes are fast and replayable after power loss.',
            'Incorrect: Unrelated to frontend assets.',
            'Incorrect: Referential integrity is enforced via constraints.',
            'Incorrect: Sorting relies on ORDER BY and indexes.'
          ],
          explanation: 'WAL powers durability and streaming replication in PostgreSQL, SQLite, and more.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'Which JOIN keeps ALL rows from the left table even when no right match exists?',
          options: ['LEFT OUTER JOIN', 'INNER JOIN', 'CROSS JOIN', 'NATURAL DELETE'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Unmatched right-side columns appear as NULL.',
            'Incorrect: INNER JOIN drops unmatched rows from both sides.',
            'Incorrect: CROSS JOIN computes the full Cartesian product.',
            'Incorrect: Not a valid SQL join type.'
          ],
          explanation: 'LEFT JOIN is ideal for finding optional relationships or missing records.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'In SQL, what does `x = NULL` evaluate to?',
          options: ['UNKNOWN (falsy in WHERE)', 'TRUE when x is NULL', 'FALSE strictly', '0'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: SQL uses three-valued logic (TRUE, FALSE, UNKNOWN); always use `IS NULL`.',
            'Incorrect: Even NULL = NULL evaluates to UNKNOWN.',
            'Incorrect: Negating UNKNOWN (NOT UNKNOWN) stays UNKNOWN, unlike FALSE.',
            'Incorrect: SQL comparison predicates return booleans/UNKNOWN, not integer 0.'
          ],
          explanation: 'Always check nullability with `IS NULL` or `IS NOT NULL`.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'What is the main trade-off of adding extra B-tree indexes to a table?',
          options: [
            'Faster reads at the cost of slower writes and additional disk space',
            'Zero cost on writes and zero disk space',
            'Prevents all SQL injection',
            'Automatically encrypts backups'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Every INSERT/UPDATE/DELETE touching indexed columns must update the index tree.',
            'Incorrect: Indexes must be stored and maintained continuously.',
            'Incorrect: Parameterized queries stop SQLi, not indexes.',
            'Incorrect: Unrelated to backup encryption.'
          ],
          explanation: 'Index selectively based on real query plans (`EXPLAIN ANALYZE`).'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What is a "dirty read" anomaly?',
          options: [
            'Reading uncommitted data modified by another transaction that may later roll back',
            'Reading data from an SSD instead of RAM',
            'A missing semicolon in SQL',
            'Running SELECT without LIMIT'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Prevented by READ COMMITTED and stricter isolation levels.',
            'Incorrect: Storage tier choice is normal caching behavior.',
            'Incorrect: That is a syntax error.',
            'Incorrect: Returns many rows, not uncommitted data.'
          ],
          explanation: 'Isolation levels trade concurrency overhead against anomaly prevention.'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'Which query pattern can take full advantage of a composite B-tree index on `(country, city)`?',
          options: [
            'WHERE country = \'US\' AND city = \'Seattle\'',
            'WHERE LOWER(city) = \'seattle\'',
            'WHERE city = \'Seattle\' alone (skipping country)',
            'WHERE country LIKE \'%S\''
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Matches the leftmost prefix of the composite index directly.',
            'Incorrect: Wrapping the column in a function prevents standard index lookup unless an expression index exists.',
            'Incorrect: Skipping the leading column prevents standard B-tree prefix seek.',
            'Incorrect: Leading wildcards (`%S`) require scanning rather than a prefix seek.'
          ],
          explanation: 'B-tree composite indexes accelerate leftmost-prefix equality and range predicates.'
        }
      ]
    },
    {
      id: 'it-web-apis-architecture',
      area: 'it',
      kind: 'knowledge',
      title: 'Web Protocols, APIs & Distributed Systems',
      difficulty: 'Intermediate',
      estimatedMinutes: 10,
      questionsPerAttempt: 6,
      summary: 'REST semantics, caching headers, CORS, CAP theorem, rate limiting, webhooks, and message queues.',
      tags: ['api', 'rest', 'http', 'distributed'],
      studyGuide: {
        overview: 'Distributed web systems exchange structured messages over HTTP while managing caching, cross-origin browser security, consistency trade-offs, and asynchronous queues.',
        keyConcepts: [
          { term: 'HTTP Methods', explanation: 'GET is safe & idempotent; PUT/DELETE are idempotent; POST creates resources and is generally non-idempotent.' },
          { term: 'CAP Theorem', explanation: 'During a network Partition (P), a distributed data store must choose between Consistency (C) and Availability (A).' },
          { term: 'HTTP Caching', explanation: 'Cache-Control sets freshness; ETag enables conditional GETs returning 304 Not Modified.' },
          { term: 'CORS', explanation: 'Browser-enforced same-origin policy exception headers (`Access-Control-Allow-Origin`) — NOT a replacement for server AuthN/AuthZ.' }
        ],
        workedExamples: [
          'If a client sends `If-None-Match: "v3"` and the resource is unchanged, the server responds `304 Not Modified` with no body.',
          'Exponential backoff with jitter spreads retries so recovering servers are not crushed by a thundering herd.'
        ],
        commonPitfalls: [
          'Treating CORS headers as an authentication barrier (curl ignores CORS completely).',
          'Retrying failed requests immediately in tight loops without backoff/jitter.'
        ]
      },
      questions: [
        {
          id: 'q1',
          type: 'choice',
          prompt: 'Which HTTP status code means "Too Many Requests" (rate limited)?',
          options: ['429', '403', '503', '304'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Often paired with a `Retry-After` header.',
            'Incorrect: 403 is Forbidden (authenticated but lacks permission).',
            'Incorrect: 503 is Service Unavailable.',
            'Incorrect: 304 is Not Modified (valid cached response).'
          ],
          explanation: 'Clients receiving 429 should back off and honor Retry-After.'
        },
        {
          id: 'q2',
          type: 'choice',
          prompt: 'Under the CAP theorem, when a network partition occurs, a distributed system must trade off:',
          options: [
            'Consistency vs. Availability',
            'CPU vs. Disk speed',
            'JSON vs. XML',
            'IPv4 vs. MAC addresses'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: CP rejects/blocks writes to prevent stale reads; AP serves potentially stale responses.',
            'Incorrect: Hardware trade-off unrelated to CAP.',
            'Incorrect: Serialization format choice.',
            'Incorrect: Unrelated networking layer detail.'
          ],
          explanation: 'Partitions are inevitable in real networks, so pick C vs. A deliberately per operation.'
        },
        {
          id: 'q3',
          type: 'choice',
          prompt: 'Which HTTP method is defined as safe and idempotent (must not mutate state)?',
          options: ['GET', 'POST', 'PATCH', 'DELETE'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: GET only retrieves representations.',
            'Incorrect: POST creates/mutates resources and is neither safe nor idempotent by default.',
            'Incorrect: PATCH mutates a resource partially.',
            'Incorrect: DELETE is idempotent but NOT safe because it deletes data.'
          ],
          explanation: 'Safe methods never alter server state, making prefetching and caching safe.'
        },
        {
          id: 'q4',
          type: 'choice',
          prompt: 'What status code does a server return when a client\'s conditional `ETag` still matches?',
          options: ['304 Not Modified', '201 Created', '409 Conflict', '500 Internal Server Error'],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Saves bandwidth by omitting the unchanged response body.',
            'Incorrect: 201 indicates a new resource was created.',
            'Incorrect: 409 indicates a state/version conflict on writes.',
            'Incorrect: 500 is an unhandled server error.'
          ],
          explanation: 'ETags + 304 turn expensive downloads into tiny header checks.'
        },
        {
          id: 'q5',
          type: 'choice',
          prompt: 'Why is random jitter added to exponential backoff retries?',
          options: [
            'To desynchronize clients and prevent thundering-herd spikes',
            'To encrypt request payloads',
            'To skip DNS resolution',
            'To force HTTP/1.0'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Spreading retries smooths traffic while an overloaded service recovers.',
            'Incorrect: Jitter is purely a timing offset.',
            'Incorrect: Unrelated to DNS.',
            'Incorrect: Unrelated to HTTP protocol version.'
          ],
          explanation: 'Without jitter, synchronized clients retry in damaging waves.'
        },
        {
          id: 'q6',
          type: 'choice',
          prompt: 'Is CORS an effective replacement for server-side authentication?',
          options: [
            'No — CORS is enforced only by browsers; tools like curl bypass it completely',
            'Yes — CORS encrypts passwords automatically',
            'Yes — curl strictly enforces Access-Control-Allow-Origin',
            'Only if wildcard `*` is enabled'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: CORS protects browser users from malicious websites reading cross-origin responses; always validate tokens server-side.',
            'Incorrect: CORS sends plain HTTP headers, not encryption.',
            'Incorrect: Non-browser HTTP clients do not enforce browser same-origin rules.',
            'Incorrect: Wildcard `*` actually opens cross-origin reading to every site.'
          ],
          explanation: 'Never rely on CORS or Origin checks alone to protect private APIs.'
        },
        {
          id: 'q7',
          type: 'choice',
          prompt: 'What is a Dead-Letter Queue (DLQ) used for in messaging architectures?',
          options: [
            'Isolating messages that repeatedly fail processing so they can be inspected without blocking the main queue',
            'Deleting all healthy messages once per minute',
            'Storing expired TLS certificates',
            'Speeding up CSS rendering'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Prevents "poison pill" messages from stalling all downstream consumers.',
            'Incorrect: DLQs specifically preserve failed messages for replay/debugging.',
            'Incorrect: Unrelated to certificates.',
            'Incorrect: Unrelated to frontend rendering.'
          ],
          explanation: 'Monitor DLQ depth with alerts and build safe replay tooling.'
        },
        {
          id: 'q8',
          type: 'choice',
          prompt: 'What does a webhook enable compared to client polling?',
          options: [
            'Event-driven server push notifying your endpoint immediately when state changes',
            'Manual FTP uploads every night',
            'Disabling all JSON parsing',
            'Unlimited free cloud storage'
          ],
          correctIndex: 0,
          optionExplanations: [
            'Correct: Cuts wasted polling requests and delivers updates in near real time.',
            'Incorrect: Webhooks are automated HTTP POST callbacks.',
            'Incorrect: Webhook payloads are typically signed JSON.',
            'Incorrect: Unrelated to storage pricing.'
          ],
          explanation: 'Always verify HMAC webhook signatures before processing incoming payloads.'
        }
      ]
    }
  ]);

  return Object.freeze({ KNOWLEDGE_TESTS });
});
