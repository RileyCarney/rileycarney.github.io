/* ==========================================================================
   apps/system/mascot/ri-nuggets.js
   Curated "nuggets" that Ri sometimes chats out on the desktop, plus a
   write-once persistence store tracking WHEN each nugget was shown so the
   same nugget is never shown more than once.
   ========================================================================== */
(function (root) {
  'use strict';

  var STORAGE_KEY = 'rc_ri_nuggets_seen_v1';
  var DEFAULT_MIN_DELAY_MS = 18 * 1000;
  var DEFAULT_MAX_DELAY_MS = 35 * 1000;
  var DEFAULT_MIN_INTERVAL_MS = 2 * 60 * 1000;
  var DEFAULT_MAX_INTERVAL_MS = 4 * 60 * 1000;

  var RAW_NUGGETS = [
    {
      id: 'first-computer-bug',
      title: 'The First Computer "Bug"',
      category: 'Computer History',
      summary: 'A literal moth got trapped in the Harvard Mark II relay in 1947—engineers taped it into the logbook.',
      detail: 'Grace Hopper’s team found a moth stuck between relay contacts inside the Harvard Mark II computer on September 9, 1947. They taped it into the logbook with the note "First actual case of bug being found." The word "bug" already existed in engineering slang, but the moth made the metaphor unforgettable.'
    },
    {
      id: 'ada-lovelace-algorithm',
      title: 'The First Published Algorithm',
      category: 'Computer History',
      summary: 'In 1843, Ada Lovelace published what is widely regarded as the first computer program—for a machine not yet built.',
      detail: 'While translating Luigi Menabrea’s notes on Charles Babbage’s Analytical Engine, Lovelace added Note G: a step-by-step table computing Bernoulli numbers using loops and variables. She also saw that such a machine could manipulate any symbols—music, logic, or text—not just numbers.'
    },
    {
      id: 'utf8-design',
      title: 'UTF-8 Was Designed on a Diner Placemat',
      category: 'Computer History',
      summary: 'Ken Thompson and Rob Pike sketched the self-synchronizing encoding behind modern UTF-8 in a New Jersey diner in 1992.',
      detail: 'UTF-8 keeps plain ASCII completely unchanged while allowing multi-byte sequences for every character in Unicode. Its leading-bit pattern lets software jump to any byte and immediately tell where a character begins—a design so clean that it now powers virtually the entire web.'
    },
    {
      id: 'apollo-core-memory',
      title: 'Rope Memory on Apollo 11',
      category: 'Computer History',
      summary: 'NASA’s Apollo Guidance Computer stored its flight software physically woven by hand with copper wire and magnetic cores.',
      detail: 'Each bit was hard-wired by threading a wire either through a tiny ferrite ring (a 1) or around it (a 0). Because the weaving was done by skilled textile workers, engineers nicknamed it "LOL memory"—Little Old Lady memory—and it survived launch vibration and radiation without flipping a single bit.'
    },
    {
      id: 'http-418-teapot',
      title: 'HTTP 418: I’m a Teapot',
      category: 'Computer History',
      summary: 'There is an official April Fools’ HTTP status code from 1998 for servers that refuse to brew coffee in a teapot.',
      detail: 'RFC 2324 defined the Hyper Text Coffee Pot Control Protocol (HTCPCP) as a playful nod to the growing web. Status 418 ("I’m a teapot") became so beloved by developers that many APIs, test suites, and websites still return it as an Easter egg decades later.'
    },
    {
      id: 'birthday-paradox',
      title: 'The Birthday Paradox',
      category: 'Mathematics',
      summary: 'In a room of just 23 people, there is slightly over a 50% chance that two of them share the same birthday.',
      detail: 'Our intuition checks how many people match *our* birthday, which is only 22 comparisons. The real question compares every pair in the room: 23 people form 23×22 / 2 = 253 distinct pairs. With 70 people, the probability climbs past 99.9%.'
    },
    {
      id: 'zero-point-nine-repeating',
      title: '0.999… Exactly Equals 1',
      category: 'Mathematics',
      summary: 'The repeating decimal 0.999… isn’t merely close to 1—in the real numbers, it is literally the same number.',
      detail: 'A quick proof: let x = 0.999…. Then 10x = 9.999…. Subtracting the first from the second gives 9x = 9, so x = 1. Another way to see it: between any two distinct real numbers there is always another number in between, and nothing fits between 0.999… and 1.'
    },
    {
      id: 'konigsberg-bridges',
      title: 'The Seven Bridges of Königsberg',
      category: 'Mathematics',
      summary: 'In 1736, Leonhard Euler proved you couldn’t walk across all seven bridges in Königsberg once—inventing graph theory.',
      detail: 'Euler realized the shapes and sizes of the islands didn’t matter; only which landmasses connected to which. Any landmass entered and exited along the route must have an even number of bridges. Since all four areas had an odd count, no single walk could cross every bridge exactly once.'
    },
    {
      id: 'gauss-sum-trick',
      title: 'Gauss’s Pairing Trick',
      category: 'Mathematics',
      summary: 'Adding 1 + 2 + 3 + … + 100 takes seconds if you pair the first and last numbers: 50 pairs of 101 equal 5,050.',
      detail: 'Legend says a young Carl Friedrich Gauss stunned his teacher with this shortcut. Pair 1 with 100, 2 with 99, 3 with 98, and so on—every pair sums to 101, and there are 50 pairs. That gives the classic formula n(n + 1) / 2 for the sum of the first n positive integers.'
    },
    {
      id: 'hilbert-hotel',
      title: 'Hilbert’s Infinite Hotel',
      category: 'Mathematics',
      summary: 'A fully booked hotel with infinitely many rooms can still fit another guest—just ask everyone in room n to move to room n + 1.',
      detail: 'Thought up by David Hilbert in 1924, this paradox shows how infinity breaks everyday arithmetic. Moving guest n to room 2n even opens up infinitely many odd-numbered rooms at once—enough for an entire infinite busload of new arrivals.'
    },
    {
      id: 'monty-hall-problem',
      title: 'Always Switch Doors',
      category: 'Puzzles',
      summary: 'In the Monty Hall game show puzzle, switching after a goat door is revealed doubles your odds of winning from 1/3 to 2/3.',
      detail: 'Your first pick has a 1/3 chance of hiding the car and a 2/3 chance of hiding a goat. When the host—who knows where the car is—opens a remaining goat door, that entire 2/3 probability concentrates onto the single unopened door you didn’t pick. Switching wins 2 out of 3 times.'
    },
    {
      id: 'mutilated-chessboard',
      title: 'The Mutilated Chessboard',
      category: 'Puzzles',
      summary: 'Remove two opposite corners from an 8×8 chessboard—you can never tile the remaining 62 squares with 31 dominoes.',
      detail: 'Every domino covers one white square and one black square. Opposite corners of a chessboard share the same color, so removing them leaves 32 squares of one color and 30 of the other. No matter how cleverly you arrange 31 dominoes, they must cover an equal number of each color—making a tiling impossible.'
    },
    {
      id: 'two-fuses-45-min',
      title: 'Measuring 45 Minutes with Two Fuses',
      category: 'Puzzles',
      summary: 'Each fuse burns for exactly 60 minutes, but unevenly. Light one at both ends and the other at one end to measure 45 minutes.',
      detail: 'Lighting both ends of fuse A makes it finish in exactly 30 minutes, regardless of how unevenly it burns. At the moment fuse A burns out, fuse B has 30 minutes left—so light B’s other end right then, and it finishes 15 minutes later (30 + 15 = 45 minutes).'
    },
    {
      id: 'prisoners-hats-parity',
      title: 'The Hat Parity Puzzle',
      category: 'Puzzles',
      summary: 'Ten prisoners in a line wearing random black or white hats can guarantee 9 of them survive—using just one bit of math.',
      detail: 'The back prisoner counts the number of black hats ahead and calls out "black" if it’s odd, "white" if it’s even (having a 50/50 shot personally). Every prisoner in front then tracks the parity of hats they hear and see, deducing their own hat color with 100% certainty.'
    },
    {
      id: 'three-light-switches',
      title: 'The Three Light Switches',
      category: 'Puzzles',
      summary: 'Three switches outside a closed room control one bulb inside. With only one visit inside, use heat as a second clue.',
      detail: 'Flip switch 1 on for a few minutes, then turn it off and flip switch 2 on. Walk into the room: if the bulb is lit, it’s switch 2; if it’s off and warm, it’s switch 1; if it’s off and cold, it’s switch 3. A classic reminder to look beyond the obvious binary signal.'
    },
    {
      id: 'binary-search',
      title: 'Binary Search',
      category: 'Algorithms',
      summary: 'Find an item in a sorted list of 1,000,000 entries in at most 20 checks by repeatedly cutting the search space in half.',
      detail: 'Instead of scanning linearly from left to right, binary search checks the middle element and discards whichever half cannot contain the target. Each step halves the remaining work, yielding O(log n) worst-case time and O(1) extra space iteratively.',
      article: {
        infobox: {
          'Class': 'Search algorithm',
          'Data structure': 'Sorted array',
          'Worst-case time': 'O(log n)',
          'Best-case time': 'O(1)',
          'Space complexity': 'O(1) iterative'
        },
        sections: [
          {
            heading: 'Problem',
            body: 'Given a sorted collection and a target value, determine whether the target is present and return its index without inspecting every element.'
          },
          {
            heading: 'How the algorithm works',
            body: 'Maintain two bounds, low and high, covering the candidate range. Inspect the midpoint mid = floor((low + high) / 2). If the midpoint matches the target, return it. If the target is smaller, move high to mid - 1; otherwise move low to mid + 1. Repeat until the range is empty.'
          },
          {
            heading: 'Exploration',
            body: 'Because the range shrinks exponentially, doubling the dataset adds only a single extra comparison. Even 1 billion sorted items take at most 30 steps. The main pitfall is forgetting the sorted precondition or overflowing (low + high) in fixed-width integers—use low + floor((high - low) / 2) instead.'
          }
        ],
        pseudocode: 'function binarySearch(arr, target):\n  low = 0\n  high = arr.length - 1\n  while low <= high:\n    mid = low + floor((high - low) / 2)\n    if arr[mid] == target: return mid\n    if arr[mid] < target: low = mid + 1\n    else: high = mid - 1\n  return -1',
        seeAlso: ['quicksort', 'euclidean-algorithm', 'gauss-sum-trick']
      }
    },
    {
      id: 'dijkstras-algorithm',
      title: 'Dijkstra’s Algorithm',
      category: 'Algorithms',
      summary: 'Find the shortest path from a starting point to every other node in a weighted graph with non-negative edges.',
      detail: 'Edsger W. Dijkstra conceived the algorithm in 1956 in about 20 minutes to find the shortest route between Dutch cities. By always expanding the closest unvisited node using a priority queue, it guarantees optimal distances when edge weights are non-negative.',
      article: {
        infobox: {
          'Class': 'Graph shortest-path',
          'Discovered': '1956 (published 1959)',
          'Author': 'Edsger W. Dijkstra',
          'Time (binary heap)': 'O((V + E) log V)',
          'Constraint': 'Non-negative weights'
        },
        sections: [
          {
            heading: 'Problem',
            body: 'Given a graph whose edges represent costs (such as travel time, distance, or network latency), compute the lowest-cost path from a source node to a destination (or to all reachable nodes).'
          },
          {
            heading: 'How the algorithm works',
            body: 'Set the source distance to 0 and all other distances to infinity. Place nodes in a min-priority queue ordered by tentative distance. Repeatedly pop the closest node u, then relax each outgoing edge (u, v): if dist[u] + weight(u, v) < dist[v], update dist[v] and push v back into the queue.'
          },
          {
            heading: 'Exploration',
            body: 'Why do negative edge weights break Dijkstra’s guarantee? Once a node is popped as the closest unvisited vertex, the algorithm assumes no later detour can make it shorter—an assumption that fails if a negative edge subtracts cost later. If you need to steer the search toward a single goal faster, add a heuristic and you get A*.'
          }
        ],
        pseudocode: 'dist[source] = 0\npush (0, source) into minHeap\nwhile minHeap is not empty:\n  (d, u) = popMin(minHeap)\n  if d > dist[u]: continue\n  for (v, w) in neighbors(u):\n    if d + w < dist[v]:\n      dist[v] = d + w\n      parent[v] = u\n      push (dist[v], v) into minHeap',
        seeAlso: ['a-star-search', 'konigsberg-bridges']
      }
    },
    {
      id: 'euclidean-algorithm',
      title: 'Euclidean Algorithm',
      category: 'Algorithms',
      summary: 'Compute the greatest common divisor (GCD) of two huge integers in microseconds using repeated remainders.',
      detail: 'Described in Euclid’s Elements around 300 BCE, this is one of the oldest algorithms still in daily use. It rests on the insight that gcd(a, b) = gcd(b, a mod b), shrinking the numbers rapidly until the remainder hits zero.',
      article: {
        infobox: {
          'Class': 'Number theory',
          'Origin': 'c. 300 BCE (Euclid)',
          'Time complexity': 'O(log min(a, b))',
          'Space complexity': 'O(1) iterative',
          'Used in': 'Fractions, RSA, cryptography'
        },
        sections: [
          {
            heading: 'Problem',
            body: 'Given two non-negative integers a and b, find the largest integer that divides both without leaving a remainder—essential for reducing fractions and computing modular inverses in cryptography.'
          },
          {
            heading: 'How the algorithm works',
            body: 'Replace (a, b) with (b, a mod b) repeatedly until b becomes 0. At that moment, a is the greatest common divisor. For example: gcd(252, 105) -> gcd(105, 42) -> gcd(42, 21) -> gcd(21, 0) = 21.'
          },
          {
            heading: 'Exploration',
            body: 'The worst-case inputs for the Euclidean algorithm are consecutive Fibonacci numbers, because each remainder step shrinks them as slowly as possible—which is why the total steps are strictly bounded by a logarithm. Extending the algorithm to track quotients also yields Bézout coefficients (ax + by = gcd(a, b)), powering RSA key generation.'
          }
        ],
        pseudocode: 'function gcd(a, b):\n  while b != 0:\n    temp = b\n    b = a mod b\n    a = temp\n  return a',
        seeAlso: ['binary-search', 'gauss-sum-trick']
      }
    },
    {
      id: 'quicksort',
      title: 'Quicksort',
      category: 'Algorithms',
      summary: 'Sort an array quickly in place by picking a pivot, partitioning smaller and larger items around it, and recursing.',
      detail: 'Invented by Tony Hoare in 1959 while working on machine translation, quicksort uses divide-and-conquer partitioning to achieve O(n log n) average time with strong cache locality and minimal extra memory.',
      article: {
        infobox: {
          'Class': 'Sorting algorithm',
          'Author': 'Tony Hoare (1959)',
          'Average time': 'O(n log n)',
          'Worst-case time': 'O(n²)',
          'Extra space': 'O(log n) stack'
        },
        sections: [
          {
            heading: 'Problem',
            body: 'Rearrange an unsorted array of comparable items into ascending order quickly while keeping extra memory usage low.'
          },
          {
            heading: 'How the algorithm works',
            body: 'Choose a pivot element. Partition the array so every element less than the pivot moves to its left and every element greater moves to its right—placing the pivot in its final sorted index. Recursively sort the left and right subarrays.'
          },
          {
            heading: 'Exploration',
            body: 'Quicksort’s Achilles’ heel is repeatedly picking a terrible pivot (for example, the smallest element in an already-sorted array), which degrades performance to O(n²). Modern implementations avoid this with random pivots, median-of-three selection, or switching to heapsort when recursion grows too deep (introsort).'
          }
        ],
        pseudocode: 'function quicksort(arr, lo, hi):\n  if lo >= hi: return\n  p = partition(arr, lo, hi)\n  quicksort(arr, lo, p - 1)\n  quicksort(arr, p + 1, hi)',
        seeAlso: ['binary-search', 'dijkstras-algorithm']
      }
    },
    {
      id: 'a-star-search',
      title: 'A* Search Algorithm',
      category: 'Algorithms',
      summary: 'Upgrade Dijkstra’s shortest-path search with a smart guess (heuristic) so games and maps explore far fewer nodes.',
      detail: 'Developed for Shakey the Robot in 1968, A* scores each candidate node with f(n) = g(n) + h(n), combining the exact cost so far (g) with an estimated cost to the goal (h). When h never overestimates, A* is guaranteed to find an optimal path.',
      article: {
        infobox: {
          'Class': 'Informed graph search',
          'Authors': 'Hart, Nilsson, Raphael (1968)',
          'Formula': 'f(n) = g(n) + h(n)',
          'Optimality': 'With admissible heuristic',
          'Used in': 'Maps, games, robotics'
        },
        sections: [
          {
            heading: 'Problem',
            body: 'Find the shortest path from a start position to a specific goal on a map or grid without wasting time expanding nodes that obviously lead away from the destination.'
          },
          {
            heading: 'How the algorithm works',
            body: 'Track g(n), the true cost from the start to node n, and h(n), an estimated cost from n to the goal (such as straight-line Euclidean distance or grid Manhattan distance). Always expand the frontier node with the lowest f(n) = g(n) + h(n).'
          },
          {
            heading: 'Exploration',
            body: 'If h(n) = 0 everywhere, A* behaves identically to Dijkstra’s algorithm. If h(n) never overestimates the true remaining cost (admissible), A* stays optimal while pruning huge regions of the map. Overestimating h(n) trades guaranteed optimality for faster greedy exploration.'
          }
        ],
        pseudocode: 'openSet = minHeap ordered by g[n] + h(n)\ng[start] = 0\npush start into openSet\nwhile openSet is not empty:\n  cur = popMin(openSet)\n  if cur == goal: return reconstructPath(cur)\n  for (next, cost) in neighbors(cur):\n    tentative = g[cur] + cost\n    if tentative < g[next]:\n      parent[next] = cur\n      g[next] = tentative\n      push next into openSet',
        seeAlso: ['dijkstras-algorithm', 'konigsberg-bridges']
      }
    }
  ];

  var NUGGETS = Object.freeze(RAW_NUGGETS.map(function (n) {
    var entry = {
      id: n.id,
      title: n.title,
      category: n.category,
      summary: n.summary,
      detail: n.detail
    };
    if (n.article) {
      entry.article = Object.freeze(n.article);
    }
    return Object.freeze(entry);
  }));

  function getDefaultStorage() {
    try {
      if (root && root.RCSecureStore && root.RCSecureStore.localStorage) {
        return root.RCSecureStore.localStorage;
      }
      if (root && root.localStorage) {
        return root.localStorage;
      }
    } catch (_e) { /* ignore */ }
    return null;
  }

  function normalizeSeenMap(raw) {
    var out = Object.create(null);
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (id) {
      var val = Number(raw[id]);
      if (id && isFinite(val) && val > 0) {
        out[id] = Math.floor(val);
      }
    });
    return out;
  }

  function createStore(opts) {
    var o = opts || {};
    var nuggets = Array.isArray(o.nuggets) ? o.nuggets : NUGGETS;
    var key = o.storageKey || STORAGE_KEY;
    var nowFn = typeof o.now === 'function' ? o.now : function () { return Date.now(); };
    var getStorage = typeof o.getStorage === 'function'
      ? o.getStorage
      : (o.storage ? function () { return o.storage; } : getDefaultStorage);
    var memoryFallback = Object.create(null);
    var knownIds = Object.create(null);
    nuggets.forEach(function (n) { knownIds[n.id] = true; });

    function readRaw() {
      var store = getStorage();
      if (!store) return normalizeSeenMap(memoryFallback);
      try {
        var text = store.getItem(key);
        if (!text) return normalizeSeenMap(memoryFallback);
        var parsed = JSON.parse(text);
        var map = normalizeSeenMap(parsed);
        // Merge in any in-memory entries not yet persisted
        Object.keys(memoryFallback).forEach(function (id) {
          if (!map[id]) map[id] = memoryFallback[id];
        });
        return map;
      } catch (_e) {
        return normalizeSeenMap(memoryFallback);
      }
    }

    function writeRaw(map) {
      memoryFallback = normalizeSeenMap(map);
      var store = getStorage();
      if (!store) return;
      try {
        store.setItem(key, JSON.stringify(memoryFallback));
      } catch (_e) { /* keep memory copy */ }
    }

    function getSeenMap() {
      return readRaw();
    }

    function isSeen(id) {
      var map = readRaw();
      return Boolean(id && map[id]);
    }

    function getSeenAt(id) {
      var map = readRaw();
      return (id && map[id]) ? map[id] : null;
    }

    function markSeen(id, timestamp) {
      if (!id || !knownIds[id]) return false;
      var map = readRaw();
      // Never overwrite the original shown timestamp
      if (map[id]) return false;
      var ts = Number(timestamp);
      var shownAt = (isFinite(ts) && ts > 0) ? Math.floor(ts) : nowFn();
      map[id] = shownAt;
      writeRaw(map);

      if (typeof root.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
        try {
          root.dispatchEvent(new CustomEvent('carnsi:nugget-seen', {
            detail: { id: id, seenAt: shownAt }
          }));
        } catch (_e) { /* ignore */ }
      }
      return true;
    }

    function getUnseen() {
      var map = readRaw();
      return nuggets.filter(function (n) { return !map[n.id]; });
    }

    function pickNextUnseen(rng) {
      var unseen = getUnseen();
      if (unseen.length === 0) return null;
      var r = typeof rng === 'function' ? rng() : Math.random();
      var idx = Math.floor(Math.max(0, Math.min(0.999999, r)) * unseen.length);
      return unseen[idx];
    }

    function getAllWithStatus() {
      var map = readRaw();
      return nuggets.map(function (n) {
        var seenAt = map[n.id] || null;
        var item = {
          id: n.id,
          title: n.title,
          category: n.category,
          summary: n.summary,
          detail: n.detail,
          seen: Boolean(seenAt),
          seenAt: seenAt
        };
        if (n.article) item.article = n.article;
        return item;
      });
    }

    function getById(id) {
      for (var i = 0; i < nuggets.length; i++) {
        if (nuggets[i].id === id) return nuggets[i];
      }
      return null;
    }

    function getStats() {
      var map = readRaw();
      var seen = 0;
      for (var i = 0; i < nuggets.length; i++) {
        if (map[nuggets[i].id]) seen++;
      }
      return {
        total: nuggets.length,
        seen: seen,
        remaining: nuggets.length - seen
      };
    }

    return Object.freeze({
      STORAGE_KEY: key,
      NUGGETS: nuggets,
      getSeenMap: getSeenMap,
      isSeen: isSeen,
      getSeenAt: getSeenAt,
      markSeen: markSeen,
      getUnseen: getUnseen,
      pickNextUnseen: pickNextUnseen,
      getAllWithStatus: getAllWithStatus,
      getById: getById,
      getStats: getStats
    });
  }

  function createNuggetScheduler(opts) {
    var o = opts || {};
    var rng = typeof o.rng === 'function' ? o.rng : Math.random;
    var setTimer = typeof o.setTimeout === 'function' ? o.setTimeout : function (fn, ms) { return root.setTimeout(fn, ms); };
    var clearTimer = typeof o.clearTimeout === 'function' ? o.clearTimeout : function (id) { root.clearTimeout(id); };
    var canShow = typeof o.canShow === 'function' ? o.canShow : function () { return true; };
    var hasMore = typeof o.hasMore === 'function' ? o.hasMore : function () { return true; };
    var onShow = typeof o.onShow === 'function' ? o.onShow : function () {};

    var minFirst = Number.isFinite(o.minFirstDelayMs) ? o.minFirstDelayMs : DEFAULT_MIN_DELAY_MS;
    var maxFirst = Number.isFinite(o.maxFirstDelayMs) ? o.maxFirstDelayMs : DEFAULT_MAX_DELAY_MS;
    var minInterval = Number.isFinite(o.minIntervalMs) ? o.minIntervalMs : DEFAULT_MIN_INTERVAL_MS;
    var maxInterval = Number.isFinite(o.maxIntervalMs) ? o.maxIntervalMs : DEFAULT_MAX_INTERVAL_MS;

    var mode = o.mode || 'occasional';
    var timerId = null;
    var running = false;
    var hasShownOnce = false;

    function randomBetween(min, max) {
      var r = Math.max(0, Math.min(1, rng()));
      return Math.round(min + r * Math.max(0, max - min));
    }

    function clearPending() {
      if (timerId !== null) {
        clearTimer(timerId);
        timerId = null;
      }
    }

    function scheduleNext(customDelayMs) {
      clearPending();
      if (!running || mode === 'off' || !hasMore()) return;
      var delay = Number.isFinite(customDelayMs)
        ? customDelayMs
        : (hasShownOnce ? randomBetween(minInterval, maxInterval) : randomBetween(minFirst, maxFirst));
      timerId = setTimer(function () {
        timerId = null;
        if (!running || mode === 'off' || !hasMore()) return;
        if (!canShow()) {
          // Retry shortly when user is busy or an overlay is open
          scheduleNext(Math.min(20000, Math.max(2000, Math.round(minFirst * 0.5))));
          return;
        }
        hasShownOnce = true;
        onShow();
        if (hasMore()) {
          scheduleNext();
        }
      }, delay);
    }

    function start() {
      running = true;
      scheduleNext();
    }

    function stop() {
      running = false;
      clearPending();
    }

    function setMode(nextMode) {
      mode = nextMode || 'occasional';
      if (mode === 'off') {
        clearPending();
      } else if (running && timerId === null && hasMore()) {
        scheduleNext();
      }
    }

    return Object.freeze({
      start: start,
      stop: stop,
      setMode: setMode,
      isScheduled: function () { return timerId !== null; }
    });
  }

  var defaultStore = createStore();

  var RiNuggets = Object.freeze({
    STORAGE_KEY: STORAGE_KEY,
    NUGGETS: NUGGETS,
    getSeenMap: defaultStore.getSeenMap,
    isSeen: defaultStore.isSeen,
    getSeenAt: defaultStore.getSeenAt,
    markSeen: defaultStore.markSeen,
    getUnseen: defaultStore.getUnseen,
    pickNextUnseen: defaultStore.pickNextUnseen,
    getAllWithStatus: defaultStore.getAllWithStatus,
    getById: defaultStore.getById,
    getStats: defaultStore.getStats,
    createStore: createStore,
    createNuggetScheduler: createNuggetScheduler
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = RiNuggets;
  }
  if (root) {
    root.RCRiNuggets = RiNuggets;
  }
})(typeof window !== 'undefined' ? window : globalThis);
