/* ==========================================================================
   apps/system/mascot/memory-insights.js
   Deterministic, rule-based local analysis engine for the "Memory" NPC.
   No network calls, no randomness, no time reads except the injected `now`.

   Exports window.RCMemoryInsights and module.exports.
   ========================================================================== */
(function (root) {
  'use strict';

  var DAY_MS = 24 * 60 * 60 * 1000;
  var MIN_TYPING_SESSIONS = 5;

  function toYmd(ts) {
    var d = new Date(ts);
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' : '') + m + '-' + (day < 10 ? '0' : '') + day;
  }

  function toMs(val) {
    if (typeof val === 'number' && isFinite(val)) return val;
    if (typeof val === 'string' && val) {
      var parsed = Date.parse(val);
      if (isFinite(parsed)) return parsed;
    }
    return null;
  }

  function fmtTime(min) {
    var m = Math.max(0, Math.min(1439, Math.round(min || 0)));
    var h = Math.floor(m / 60);
    var mm = m % 60;
    return (h < 10 ? '0' : '') + h + ':' + (mm < 10 ? '0' : '') + mm;
  }

  function plural(n, word) {
    return n + ' ' + word + (n === 1 ? '' : 's');
  }

  function unavailable(label, res, appSlug) {
    if (res && res.locked) {
      return {
        headline: label + ' is locked.',
        facts: [res.error || 'Unlock it in the app and ask me again.'],
        suggestion: appSlug ? { label: 'Open ' + label, app: appSlug } : null
      };
    }
    return {
      headline: 'Could not read ' + label + '.',
      facts: [(res && res.error) || 'No data available yet.'],
      suggestion: appSlug ? { label: 'Open ' + label, app: appSlug } : null
    };
  }

  function agenda(snap, now) {
    var res = snap && snap.calendar;
    if (!res || !res.ok) return unavailable('Calendar', res, 'calendar');
    var events = (res.data && res.data.events) || [];
    if (!events.length) {
      return {
        headline: 'Your calendar is wide open.',
        facts: ['No saved events found.'],
        suggestion: { label: 'Open Calendar', app: 'calendar' }
      };
    }
    var today = toYmd(now);
    var todays = events.filter(function (e) { return e.date === today; })
      .sort(function (a, b) { return (a.startMin || 0) - (b.startMin || 0); });
    var upcoming = events.filter(function (e) { return e.date >= today; })
      .sort(function (a, b) { return a.date === b.date ? (a.startMin || 0) - (b.startMin || 0) : (a.date < b.date ? -1 : 1); });

    // Busiest day in next 7 days
    var weekEnd = toYmd(now + 6 * DAY_MS);
    var counts = Object.create(null);
    events.forEach(function (e) {
      if (e.date >= today && e.date <= weekEnd) {
        counts[e.date] = (counts[e.date] || 0) + 1;
      }
    });
    var busiestDay = null;
    var busiestCount = 0;
    Object.keys(counts).sort().forEach(function (d) {
      if (counts[d] > busiestCount) {
        busiestCount = counts[d];
        busiestDay = d;
      }
    });

    var facts = [];
    if (todays.length) {
      var first = todays[0];
      var when = first.allDay ? 'all day' : 'at ' + fmtTime(first.startMin);
      facts.push('Next today: ' + (first.title || 'Untitled') + ' (' + when + ').');
    } else if (upcoming.length) {
      facts.push('Next upcoming: ' + (upcoming[0].title || 'Untitled') + ' on ' + upcoming[0].date + '.');
    }
    if (busiestDay && busiestCount > 1) {
      facts.push('Busiest day this week: ' + busiestDay + ' (' + plural(busiestCount, 'event') + ').');
    }
    facts.push(plural(events.length, 'total event') + ' stored.');

    return {
      headline: todays.length
        ? plural(todays.length, 'event') + ' today.'
        : 'No events scheduled today.',
      facts: facts,
      suggestion: { label: 'Open Calendar', app: 'calendar' }
    };
  }

  function tasks(snap, now) {
    var res = snap && snap.todo;
    var vRes = snap && snap['todo-vault'];
    if ((!res || !res.ok) && (!vRes || !vRes.ok)) return unavailable('To-Do', res || vRes, 'to-do-list');

    var list = (res && res.ok && res.data && Array.isArray(res.data.tasks)) ? res.data.tasks.slice() : [];
    var vaultIncluded = false;
    if (vRes && vRes.ok && vRes.data && Array.isArray(vRes.data.tasks)) {
      list = list.concat(vRes.data.tasks);
      vaultIncluded = true;
    }

    var open = list.filter(function (t) { return !t.done; });
    var done = list.filter(function (t) { return t.done; });
    var weekAgo = now - 7 * DAY_MS;
    var staleCutoff = now - 30 * DAY_MS;
    var completedWeek = done.filter(function (t) {
      var ts = toMs(t.completedAt || t.updatedAt);
      return ts !== null && ts >= weekAgo;
    }).length;
    var stale = open.filter(function (t) {
      var ts = toMs(t.createdAt || t.updatedAt);
      return ts !== null && ts < staleCutoff;
    }).length;

    var facts = [];
    if (completedWeek > 0) facts.push(plural(completedWeek, 'task') + ' completed in the last 7 days.');
    if (stale > 0) facts.push(plural(stale, 'open task') + ' look stale (older than 30 days).');
    if (res && res.data && res.data.folderCount) facts.push('Organized across ' + plural(res.data.folderCount, 'folder') + '.');
    if (vaultIncluded) {
      facts.push('Includes unlocked To-Do Vault items (in-memory only).');
    } else if (res && res.data && res.data.vaultLocked) {
      facts.push('Your To-Do vault is locked. Unlock it in To-Do to include those items.');
    }

    return {
      headline: open.length
        ? plural(open.length, 'open task') + ', ' + done.length + ' done.'
        : (done.length ? 'All ' + done.length + ' tasks completed!' : 'No tasks yet.'),
      facts: facts.length ? facts : ['Your list is empty right now.'],
      suggestion: { label: 'Open To-Do', app: 'to-do-list' }
    };
  }

  function typing(snap) {
    var res = snap && snap.typing;
    var vRes = snap && snap['typing-vault'];
    if ((!res || !res.ok) && (!vRes || !vRes.ok)) return unavailable('Typist', res || vRes, 'rc-typing');

    var sessions = (res && res.ok && res.data && Array.isArray(res.data.sessions)) ? res.data.sessions.slice() : [];
    var vaultIncluded = false;
    if (vRes && vRes.ok && vRes.data && Array.isArray(vRes.data.sessions)) {
      sessions = sessions.concat(vRes.data.sessions);
      vaultIncluded = true;
    }

    var facts = [];
    if (sessions.length < MIN_TYPING_SESSIONS) {
      facts.push('Need at least ' + MIN_TYPING_SESSIONS + ' sessions to spot a trend (' + sessions.length + ' recorded).');
      if (res && res.data && res.data.certificateCount) {
        facts.push(plural(res.data.certificateCount, 'certificate') + ' earned.');
      }
      return {
        headline: 'Not enough typing data yet.',
        facts: facts,
        suggestion: { label: 'Open Typist', app: 'rc-typing' }
      };
    }

    var recent = sessions.slice(-10);
    var prev = sessions.slice(Math.max(0, sessions.length - 20), Math.max(0, sessions.length - 10));
    function avg(arr, key) {
      if (!arr.length) return 0;
      var sum = 0;
      arr.forEach(function (x) { sum += Number(x[key]) || 0; });
      return sum / arr.length;
    }
    var avgWpm = Math.round(avg(recent, 'wpm'));
    var avgAcc = Math.round(avg(recent, 'accuracy'));
    facts.push('Average accuracy (last ' + recent.length + '): ' + avgAcc + '%.');
    if (prev.length >= 3) {
      var diff = Math.round(avg(recent, 'wpm') - avg(prev, 'wpm'));
      facts.push(diff === 0
        ? 'Speed is steady vs. the previous ' + prev.length + ' sessions.'
        : (diff > 0 ? 'Up ' : 'Down ') + Math.abs(diff) + ' WPM vs. the previous ' + prev.length + ' sessions.');
    }
    if (res && res.data && res.data.certificateCount) {
      facts.push(plural(res.data.certificateCount, 'certificate') + ' earned.');
    }
    if (vaultIncluded) facts.push('Includes unlocked Typist Vault sessions (in-memory only).');
    else if (res && res.data && res.data.vaultLocked) {
      facts.push('Your Typist vault is locked. Unlock it in Typist to include vault sessions.');
    }

    return {
      headline: 'Average ' + avgWpm + ' WPM over the last ' + recent.length + ' sessions.',
      facts: facts,
      suggestion: { label: 'Open Typist', app: 'rc-typing' }
    };
  }

  function travel(snap, now) {
    var res = snap && snap.travel;
    if (!res || !res.ok) return unavailable('Travel', res, 'rc-travel');
    var trips = (res.data && res.data.trips) || [];
    var locCount = (res.data && res.data.locationCount) || 0;
    var today = toYmd(now);
    var upcoming = trips.filter(function (t) { return t.start && t.start >= today; });
    var active = trips.filter(function (t) { return t.status === 'active'; });

    var facts = [];
    if (locCount) facts.push(plural(locCount, 'saved location') + ' in your map database.');
    if (active.length) facts.push(plural(active.length, 'active trip') + '.');
    if (upcoming.length) {
      upcoming.sort(function (a, b) { return a.start < b.start ? -1 : 1; });
      facts.push('Next trip: ' + (upcoming[0].name || 'Untitled') + ' starting ' + upcoming[0].start + '.');
    } else if (trips.length) {
      facts.push('No upcoming trips scheduled yet.');
    }

    return {
      headline: trips.length
        ? plural(trips.length, 'trip') + ' saved.'
        : (locCount ? plural(locCount, 'location') + ' saved, no trips yet.' : 'No travel plans saved yet.'),
      facts: facts.length ? facts : ['Add a trip or location in Travel Planner to see insights.'],
      suggestion: { label: 'Open Travel', app: 'rc-travel' }
    };
  }

  function returns(snap, now) {
    var res = snap && snap.returns;
    if (!res || !res.ok) return unavailable('Amazon Returns', res, 'amazon-returns');
    var items = (res.data && res.data.items) || [];
    if (!items.length) {
      return {
        headline: 'No returns logged.',
        facts: ['Everything looks settled.'],
        suggestion: { label: 'Open Returns', app: 'amazon-returns' }
      };
    }
    var pending = items.filter(function (it) {
      var st = String(it.status || '').toLowerCase();
      return st !== 'done' && st !== 'returned' && st !== 'completed';
    });
    var oldestDays = null;
    pending.forEach(function (it) {
      var ts = toMs(it.createdAt);
      if (ts !== null) {
        var days = Math.max(0, Math.floor((now - ts) / DAY_MS));
        if (oldestDays === null || days > oldestDays) oldestDays = days;
      }
    });
    var facts = [plural(items.length, 'total return record') + '.'];
    if (oldestDays !== null) {
      facts.push('Oldest open item was added ' + plural(oldestDays, 'day') + ' ago.');
    }
    facts.push('QR images are never read or analyzed.');

    return {
      headline: pending.length
        ? plural(pending.length, 'item') + ' awaiting return.'
        : 'All logged returns are complete.',
      facts: facts,
      suggestion: { label: 'Open Returns', app: 'amazon-returns' }
    };
  }

  function formatAppName(slug, v) {
    if (v && typeof v === 'object' && typeof v.title === 'string') {
      var t = v.title.trim();
      if (t && t !== slug) return t;
    }
    return String(slug || '').replace(/[-_]+/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
  }

  function usage(snap) {
    var res = snap && snap.usage;
    if (!res || !res.ok) return unavailable('Desktop Usage', res, null);
    var stats = (res.data && res.data.stats) || {};
    var entries = Object.keys(stats).map(function (slug) {
      var v = stats[slug];
      var count = typeof v === 'number' ? v : (v && typeof v.opens === 'number' ? v.opens : (v && typeof v.count === 'number' ? v.count : 0));
      var timeMs = (v && typeof v === 'object' && typeof v.timeMs === 'number' && isFinite(v.timeMs) && v.timeMs > 0) ? v.timeMs : 0;
      return { slug: slug, name: formatAppName(slug, v), count: count, timeMs: timeMs };
    }).filter(function (e) { return e.count > 0; }).sort(function (a, b) { return b.count - a.count; });

    if (!entries.length) {
      return {
        headline: 'Not enough usage history yet.',
        facts: ['Keep opening apps and I will spot your favorites.'],
        suggestion: null
      };
    }
    var top = entries.slice(0, 3).map(function (e) { return e.name + ' (' + e.count + ')'; });
    var facts = ['Top apps: ' + top.join(', ') + '.'];
    if (res.data.activityCount) facts.push(plural(res.data.activityCount, 'recent activity entry') + '.');
    var spent = '';
    if (entries[0].timeMs > 0) {
      var mins = Math.round(entries[0].timeMs / 60000);
      spent = ' (' + (mins < 1 ? '<1 minute' : plural(mins, 'minute')) + ' spent)';
    }
    return {
      headline: 'Most used: ' + entries[0].name + spent + '.',
      facts: facts,
      suggestion: null
    };
  }

  function nuggets(snap) {
    var res = snap && snap.nuggets;
    if (!res || !res.ok) return unavailable('Nuggets', res, 'nugget');
    var d = res.data || {};
    var byCat = d.byCategory || {};
    var topUnseenCat = null;
    var topUnseenCount = 0;
    Object.keys(byCat).sort().forEach(function (c) {
      if (byCat[c].unseen > topUnseenCount) {
        topUnseenCount = byCat[c].unseen;
        topUnseenCat = c;
      }
    });
    var facts = [];
    if (topUnseenCat) facts.push(topUnseenCat + ' has the most unseen (' + topUnseenCount + ').');
    if (d.unseen === 0) facts.push('You have seen every single nugget!');
    return {
      headline: 'Seen ' + (d.seen || 0) + ' of ' + (d.total || 0) + ' nuggets.',
      facts: facts.length ? facts : ['Ri shares new nuggets as you use the desktop.'],
      suggestion: { label: 'Open Nugget', app: 'nugget' }
    };
  }

  function crossLinks(snap, now) {
    var links = [];
    var cal = snap && snap.calendar && snap.calendar.ok ? snap.calendar.data.events : [];
    var trips = snap && snap.travel && snap.travel.ok ? snap.travel.data.trips : [];
    if (cal.length && trips.length) {
      var today = toYmd(now);
      trips.forEach(function (t) {
        if (!t.start || !t.end || t.end < today) return;
        var hits = cal.filter(function (e) { return e.date >= t.start && e.date <= t.end; });
        if (hits.length > 0) {
          links.push('Trip "' + (t.name || 'Untitled') + '" overlaps ' + plural(hits.length, 'calendar event') + '.');
        }
      });
    }
    return links;
  }

  function overview(snap, now) {
    var keys = snap ? Object.keys(snap) : [];
    if (!keys.length) {
      return {
        headline: 'No sources enabled yet.',
        facts: ['Open "Choose what Memory can see" to turn on the apps you want me to read.'],
        suggestion: null
      };
    }
    var facts = [];
    var calRes = snap.calendar;
    var hasCalEvents = calRes && calRes.ok && calRes.data && Array.isArray(calRes.data.events) && calRes.data.events.length > 0;
    if (hasCalEvents) {
      facts.push(agenda(snap, now).headline);
    }
    if ((snap.todo && snap.todo.ok && snap.todo.data && Array.isArray(snap.todo.data.tasks) && snap.todo.data.tasks.length) ||
        (snap['todo-vault'] && snap['todo-vault'].ok && snap['todo-vault'].data && Array.isArray(snap['todo-vault'].data.tasks) && snap['todo-vault'].data.tasks.length)) {
      facts.push(tasks(snap, now).headline);
    }
    if (snap.returns && snap.returns.ok && snap.returns.data && Array.isArray(snap.returns.data.items) && snap.returns.data.items.length) {
      facts.push(returns(snap, now).headline);
    }
    var typCount = ((snap.typing && snap.typing.ok && snap.typing.data && Array.isArray(snap.typing.data.sessions)) ? snap.typing.data.sessions.length : 0) +
      ((snap['typing-vault'] && snap['typing-vault'].ok && snap['typing-vault'].data && Array.isArray(snap['typing-vault'].data.sessions)) ? snap['typing-vault'].data.sessions.length : 0);
    if (typCount >= MIN_TYPING_SESSIONS) {
      facts.push(typing(snap).headline);
    }
    if (snap.travel && snap.travel.ok && snap.travel.data &&
        ((Array.isArray(snap.travel.data.trips) && snap.travel.data.trips.length) || snap.travel.data.locationCount)) {
      facts.push(travel(snap, now).headline);
    }
    if (snap.usage && snap.usage.ok) {
      var uIns = usage(snap);
      if (uIns.headline !== 'Not enough usage history yet.') {
        facts.push(uIns.headline);
      }
    }
    if (snap.paint && snap.paint.ok && snap.paint.data && snap.paint.data.hasAutosave) {
      facts.push('Paint has an autosaved canvas.');
    }
    var links = crossLinks(snap, now);
    links.forEach(function (l) { facts.push(l); });

    if (!facts.length) {
      return {
        headline: 'Your calendar is wide open.',
        facts: [],
        suggestion: null
      };
    }

    if (calRes && calRes.ok && !hasCalEvents) {
      facts.unshift('Your calendar is wide open.');
    }

    return {
      headline: 'Here is your daily briefing.',
      facts: facts,
      suggestion: null
    };
  }

  function routeQuestion(text) {
    var q = String(text || '').toLowerCase().trim();
    if (!q) return 'overview';
    if (/\b(brief|briefing|summary|overview|today|all|everything)\b/.test(q)) return 'overview';
    if (/\b(calendar|event|meeting|schedule|agenda|tomorrow|week)\b/.test(q)) return 'agenda';
    if (/\b(todo|to-do|task|checklist|chore|overdue|stale)\b/.test(q)) return 'tasks';
    if (/\b(typ|wpm|speed|accuracy|certificate|keyboard)\b/.test(q)) return 'typing';
    if (/\b(travel|trip|flight|hotel|vacation|place|map)\b/.test(q)) return 'travel';
    if (/\b(return|amazon|refund|qr|drop-?off|order)\b/.test(q)) return 'returns';
    if (/\b(use|usage|popular|often|favorite|stats|activity)\b/.test(q)) return 'usage';
    if (/\b(nugget|fact|trivia)\b/.test(q)) return 'nuggets';
    return 'unknown';
  }

  function answer(intent, snap, now) {
    var ts = typeof now === 'number' ? now : Date.now();
    switch (intent) {
      case 'overview': return overview(snap, ts);
      case 'agenda': return agenda(snap, ts);
      case 'tasks': return tasks(snap, ts);
      case 'typing': return typing(snap, ts);
      case 'travel': return travel(snap, ts);
      case 'returns': return returns(snap, ts);
      case 'usage': return usage(snap, ts);
      case 'nuggets': return nuggets(snap, ts);
      default:
        return {
          headline: "I'm not sure how to answer that yet.",
          facts: [
            'Try asking about your calendar, tasks, typing progress, travel, returns, app usage, nuggets, or a daily briefing.'
          ],
          suggestion: null
        };
    }
  }

  var MemoryInsights = Object.freeze({
    MIN_TYPING_SESSIONS: MIN_TYPING_SESSIONS,
    agenda: agenda,
    tasks: tasks,
    typing: typing,
    travel: travel,
    returns: returns,
    usage: usage,
    nuggets: nuggets,
    overview: overview,
    crossLinks: crossLinks,
    routeQuestion: routeQuestion,
    answer: answer
  });

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = MemoryInsights;
  }
  if (root) {
    root.RCMemoryInsights = MemoryInsights;
  }
})(typeof window !== 'undefined' ? window : globalThis);
