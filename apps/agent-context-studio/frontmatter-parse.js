/* ============================================================
   frontmatter-parse.js — Strict safe YAML frontmatter parser/serializer
   Supports scalars, quoted strings, literal/folded blocks, flat/nested
   arrays and maps. Rejects anchors, aliases, merge keys, custom tags,
   multi-document markers, tab indentation, and prototype-polluting keys.
   UMD: window.FrontmatterParse / module.exports
   ============================================================ */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.FrontmatterParse = factory();
  }
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var MAX_DEPTH = 16;
  var MAX_KEYS = 200;
  var UNSAFE_KEYS = Object.create(null);
  UNSAFE_KEYS.__proto__ = true;
  UNSAFE_KEYS.constructor = true;
  UNSAFE_KEYS.prototype = true;

  function makeError(line, column, code, message) {
    return { line: line, column: column, code: code, message: message };
  }

  function isSafeKey(key) {
    return typeof key === 'string' && key.length > 0 && !UNSAFE_KEYS[key];
  }

  function countIndent(line) {
    var i = 0;
    while (i < line.length && line.charCodeAt(i) === 32) {
      i++;
    }
    return i;
  }

  function stripInlineComment(value) {
    var inSingle = false;
    var inDouble = false;
    var escaped = false;
    for (var i = 0; i < value.length; i++) {
      var ch = value[i];
      if (inDouble) {
        if (escaped) {
          escaped = false;
        } else if (ch === '\\') {
          escaped = true;
        } else if (ch === '"') {
          inDouble = false;
        }
      } else if (inSingle) {
        if (ch === "'") {
          if (value[i + 1] === "'") {
            i++;
          } else {
            inSingle = false;
          }
        }
      } else {
        if (ch === '"') {
          inDouble = true;
        } else if (ch === "'") {
          inSingle = true;
        } else if (ch === '#' && (i === 0 || /\s/.test(value[i - 1]))) {
          return value.slice(0, i).trimEnd();
        }
      }
    }
    return value.trimEnd();
  }

  function checkDisallowedConstruct(rawVal, lineNum, errors) {
    var trimmed = rawVal.trim();
    if (!trimmed) return false;
    if (trimmed[0] === '&') {
      errors.push(makeError(lineNum, 1, 'yaml-anchor', 'YAML anchors (&...) are not allowed in strict frontmatter mode.'));
      return true;
    }
    if (trimmed[0] === '*') {
      errors.push(makeError(lineNum, 1, 'yaml-alias', 'YAML aliases (*...) are not allowed in strict frontmatter mode.'));
      return true;
    }
    if (/^![a-zA-Z0-9!:/._-]/.test(trimmed)) {
      errors.push(makeError(lineNum, 1, 'yaml-tag', 'Custom YAML tags (!...) are not allowed in strict frontmatter mode.'));
      return true;
    }
    // Anchors/aliases inside flow values outside quotes
    var inS = false;
    var inD = false;
    var esc = false;
    for (var i = 0; i < trimmed.length; i++) {
      var c = trimmed[i];
      if (inD) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inD = false;
      } else if (inS) {
        if (c === "'") {
          if (trimmed[i + 1] === "'") i++;
          else inS = false;
        }
      } else {
        if (c === '"') inD = true;
        else if (c === "'") inS = true;
        else if (c === '#' && i > 0 && /\s/.test(trimmed[i - 1])) break;
        else if ((c === '&' || c === '*') && (i === 0 || /[\s\[{,]/.test(trimmed[i - 1]))) {
          var kind = c === '&' ? 'yaml-anchor' : 'yaml-alias';
          var label = c === '&' ? 'anchors (&...)' : 'aliases (*...)';
          errors.push(makeError(lineNum, i + 1, kind, 'YAML ' + label + ' are not allowed in strict frontmatter mode.'));
          return true;
        } else if (c === '!' && i > 0 && /[\s\[{,]/.test(trimmed[i - 1]) && /^![a-zA-Z0-9!:/._-]/.test(trimmed.slice(i))) {
          errors.push(makeError(lineNum, i + 1, 'yaml-tag', 'Custom YAML tags (!...) are not allowed in strict frontmatter mode.'));
          return true;
        }
      }
    }
    return false;
  }

  function parseDoubleQuoted(s, lineNum, errors) {
    var out = '';
    for (var i = 1; i < s.length; i++) {
      var ch = s[i];
      if (ch === '\\') {
        var next = s[i + 1];
        i++;
        if (next === 'n') out += '\n';
        else if (next === 'r') out += '\r';
        else if (next === 't') out += '\t';
        else if (next === '\\') out += '\\';
        else if (next === '"') out += '"';
        else if (next === '/') out += '/';
        else if (next === '0') out += '\0';
        else if (next === 'u' && /^[0-9a-fA-F]{4}$/.test(s.slice(i + 1, i + 5))) {
          out += String.fromCharCode(parseInt(s.slice(i + 1, i + 5), 16));
          i += 4;
        } else if (next === undefined) {
          errors.push(makeError(lineNum, i + 1, 'invalid-escape', 'Unterminated escape sequence in double-quoted string.'));
          return out;
        } else {
          out += next;
        }
      } else if (ch === '"') {
        var rest = s.slice(i + 1).trim();
        if (rest.length > 0) {
          errors.push(makeError(lineNum, i + 2, 'trailing-chars', 'Unexpected characters after closing double quote.'));
        }
        return out;
      } else {
        out += ch;
      }
    }
    errors.push(makeError(lineNum, 1, 'unclosed-quote', 'Unclosed double-quoted string.'));
    return out;
  }

  function parseSingleQuoted(s, lineNum, errors) {
    var out = '';
    for (var i = 1; i < s.length; i++) {
      var ch = s[i];
      if (ch === "'") {
        if (s[i + 1] === "'") {
          out += "'";
          i++;
        } else {
          var rest = s.slice(i + 1).trim();
          if (rest.length > 0) {
            errors.push(makeError(lineNum, i + 2, 'trailing-chars', 'Unexpected characters after closing single quote.'));
          }
          return out;
        }
      } else {
        out += ch;
      }
    }
    errors.push(makeError(lineNum, 1, 'unclosed-quote', 'Unclosed single-quoted string.'));
    return out;
  }

  function splitFlowTopLevel(str, lineNum, errors) {
    var items = [];
    var current = '';
    var depth = 0;
    var inS = false;
    var inD = false;
    var esc = false;
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (inD) {
        current += ch;
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inD = false;
      } else if (inS) {
        current += ch;
        if (ch === "'") {
          if (str[i + 1] === "'") {
            current += "'";
            i++;
          } else {
            inS = false;
          }
        }
      } else {
        if (ch === '"') {
          inD = true;
          current += ch;
        } else if (ch === "'") {
          inS = true;
          current += ch;
        } else if (ch === '[' || ch === '{') {
          depth++;
          if (depth > MAX_DEPTH) {
            errors.push(makeError(lineNum, i + 1, 'max-depth', 'Flow collection nesting exceeds maximum depth.'));
            return items;
          }
          current += ch;
        } else if (ch === ']' || ch === '}') {
          depth--;
          current += ch;
        } else if (ch === ',' && depth === 0) {
          if (current.trim().length > 0) {
            items.push(current.trim());
          }
          current = '';
        } else {
          current += ch;
        }
      }
    }
    if (current.trim().length > 0) {
      items.push(current.trim());
    }
    return items;
  }

  function findColonOutsideQuotes(str) {
    var inS = false;
    var inD = false;
    var esc = false;
    var depth = 0;
    for (var i = 0; i < str.length; i++) {
      var ch = str[i];
      if (inD) {
        if (esc) esc = false;
        else if (ch === '\\') esc = true;
        else if (ch === '"') inD = false;
      } else if (inS) {
        if (ch === "'") {
          if (str[i + 1] === "'") i++;
          else inS = false;
        }
      } else {
        if (ch === '"') inD = true;
        else if (ch === "'") inS = true;
        else if (ch === '[' || ch === '{') depth++;
        else if (ch === ']' || ch === '}') depth--;
        else if (ch === ':' && depth === 0) {
          if (i === str.length - 1 || /\s/.test(str[i + 1])) {
            return i;
          }
        }
      }
    }
    return -1;
  }

  function parseScalar(raw, lineNum, errors, depth) {
    var stripped = stripInlineComment(raw).trim();
    if (!stripped) return '';
    if (checkDisallowedConstruct(stripped, lineNum, errors)) return null;

    if (stripped[0] === '"') return parseDoubleQuoted(stripped, lineNum, errors);
    if (stripped[0] === "'") return parseSingleQuoted(stripped, lineNum, errors);

    if (stripped[0] === '[' && stripped[stripped.length - 1] === ']') {
      if (depth >= MAX_DEPTH) {
        errors.push(makeError(lineNum, 1, 'max-depth', 'Nesting depth exceeds maximum allowed (' + MAX_DEPTH + ').'));
        return [];
      }
      var innerArr = stripped.slice(1, -1).trim();
      if (!innerArr) return [];
      var arrParts = splitFlowTopLevel(innerArr, lineNum, errors);
      return arrParts.map(function (p) {
        return parseScalar(p, lineNum, errors, depth + 1);
      });
    }

    if (stripped[0] === '{' && stripped[stripped.length - 1] === '}') {
      if (depth >= MAX_DEPTH) {
        errors.push(makeError(lineNum, 1, 'max-depth', 'Nesting depth exceeds maximum allowed (' + MAX_DEPTH + ').'));
        return {};
      }
      var innerObj = stripped.slice(1, -1).trim();
      var obj = {};
      if (!innerObj) return obj;
      var pairs = splitFlowTopLevel(innerObj, lineNum, errors);
      for (var i = 0; i < pairs.length; i++) {
        var cIdx = findColonOutsideQuotes(pairs[i]);
        if (cIdx === -1) {
          errors.push(makeError(lineNum, 1, 'invalid-flow-map', 'Expected key: value inside flow mapping.'));
          continue;
        }
        var rawKey = pairs[i].slice(0, cIdx).trim();
        var key = (rawKey[0] === '"' || rawKey[0] === "'")
          ? String(parseScalar(rawKey, lineNum, errors, depth + 1))
          : rawKey;
        if (key === '<<') {
          errors.push(makeError(lineNum, 1, 'yaml-merge-key', 'YAML merge keys (<<) are not allowed.'));
          continue;
        }
        if (!isSafeKey(key)) {
          errors.push(makeError(lineNum, 1, 'unsafe-key', 'Disallowed key name "' + key + '".'));
          continue;
        }
        if (Object.prototype.hasOwnProperty.call(obj, key)) {
          errors.push(makeError(lineNum, 1, 'duplicate-key', 'Duplicate key "' + key + '" in mapping.'));
          continue;
        }
        obj[key] = parseScalar(pairs[i].slice(cIdx + 1), lineNum, errors, depth + 1);
      }
      return obj;
    }

    if (stripped[0] === '[' || stripped[0] === '{') {
      errors.push(makeError(lineNum, 1, 'unclosed-flow', 'Unclosed flow collection (missing closing bracket/brace).'));
      return stripped;
    }

    if (stripped === 'true' || stripped === 'True' || stripped === 'TRUE') return true;
    if (stripped === 'false' || stripped === 'False' || stripped === 'FALSE') return false;
    if (stripped === 'null' || stripped === 'Null' || stripped === 'NULL' || stripped === '~') return null;
    if (/^-?(?:0|[1-9][0-9]*)$/.test(stripped)) {
      var intVal = Number(stripped);
      if (Number.isSafeInteger(intVal)) return intVal;
    }
    if (/^-?(?:0|[1-9][0-9]*)\.[0-9]+$/.test(stripped)) {
      return Number(stripped);
    }
    return stripped;
  }

  function parseBlockString(lines, startIdx, parentIndent, indicator, lineOffset) {
    var chomp = 'clip';
    if (indicator.indexOf('-') !== -1) chomp = 'strip';
    else if (indicator.indexOf('+') !== -1) chomp = 'keep';
    var folded = indicator[0] === '>';

    var collected = [];
    var contentIndent = -1;
    var i = startIdx;

    while (i < lines.length) {
      var rawLine = lines[i];
      if (rawLine.trim() === '') {
        collected.push('');
        i++;
        continue;
      }
      var ind = countIndent(rawLine);
      if (ind <= parentIndent) {
        break;
      }
      if (contentIndent === -1) {
        contentIndent = ind;
      }
      if (ind < contentIndent) {
        break;
      }
      collected.push(rawLine.slice(contentIndent));
      i++;
    }

    var trailingBlanks = 0;
    while (collected.length > 0 && collected[collected.length - 1] === '') {
      collected.pop();
      trailingBlanks++;
    }

    var result = '';
    if (collected.length === 0) {
      result = '';
    } else if (folded) {
      var parts = [];
      var para = [];
      for (var k = 0; k < collected.length; k++) {
        if (collected[k] === '') {
          if (para.length > 0) {
            parts.push(para.join(' '));
            para = [];
          }
          parts.push('');
        } else {
          para.push(collected[k]);
        }
      }
      if (para.length > 0) {
        parts.push(para.join(' '));
      }
      result = parts.join('\n');
    } else {
      result = collected.join('\n');
    }

    if (chomp === 'clip') {
      if (collected.length > 0 || trailingBlanks > 0) result += '\n';
    } else if (chomp === 'keep') {
      if (collected.length > 0) result += '\n';
      for (var t = 0; t < trailingBlanks; t++) result += '\n';
    }

    void lineOffset;
    return { value: result, nextIndex: i };
  }

  function parseBlock(lines, startIdx, minIndent, lineOffset, errors, keyLines, depth, keyCounter) {
    if (depth > MAX_DEPTH) {
      errors.push(makeError(startIdx + lineOffset, 1, 'max-depth', 'YAML nesting depth exceeds maximum (' + MAX_DEPTH + ').'));
      return { value: null, nextIndex: lines.length };
    }

    var i = startIdx;
    while (i < lines.length) {
      var peek = lines[i];
      if (peek.trim() === '' || peek.trim()[0] === '#') {
        i++;
        continue;
      }
      if (/^\t+/.test(peek)) {
        errors.push(makeError(i + lineOffset, 1, 'tab-indentation', 'Tab characters are not allowed for YAML indentation; use spaces.'));
        i++;
        continue;
      }
      break;
    }

    if (i >= lines.length) {
      return { value: null, nextIndex: i };
    }

    var firstIndent = countIndent(lines[i]);
    if (firstIndent < minIndent) {
      return { value: null, nextIndex: i };
    }

    var firstTrimmed = lines[i].slice(firstIndent);
    if (firstTrimmed === '-' || firstTrimmed.indexOf('- ') === 0) {
      return parseSequence(lines, i, firstIndent, lineOffset, errors, keyLines, depth, keyCounter);
    }
    return parseMapping(lines, i, firstIndent, lineOffset, errors, keyLines, depth, keyCounter);
  }

  function parseSequence(lines, startIdx, baseIndent, lineOffset, errors, keyLines, depth, keyCounter) {
    var arr = [];
    var i = startIdx;

    while (i < lines.length) {
      var raw = lines[i];
      var trimmedAll = raw.trim();
      if (trimmedAll === '' || trimmedAll[0] === '#') {
        i++;
        continue;
      }
      if (/^\t/.test(raw)) {
        errors.push(makeError(i + lineOffset, 1, 'tab-indentation', 'Tab characters are not allowed for YAML indentation; use spaces.'));
        i++;
        continue;
      }
      var ind = countIndent(raw);
      if (ind < baseIndent) break;
      if (ind > baseIndent) {
        errors.push(makeError(i + lineOffset, ind + 1, 'bad-indent', 'Unexpected indentation inside sequence.'));
        i++;
        continue;
      }
      var content = raw.slice(ind);
      if (content !== '-' && content.indexOf('- ') !== 0) {
        break;
      }
      var afterDash = content.length === 1 ? '' : content.slice(2);
      var afterTrim = afterDash.trim();

      if (afterTrim === '|' || afterTrim === '|-' || afterTrim === '|+' ||
          afterTrim === '>' || afterTrim === '>-' || afterTrim === '>+') {
        var bStr = parseBlockString(lines, i + 1, baseIndent, afterTrim, lineOffset);
        arr.push(bStr.value);
        i = bStr.nextIndex;
        continue;
      }

      if (afterTrim === '' || afterTrim[0] === '#') {
        var nested = parseBlock(lines, i + 1, baseIndent + 1, lineOffset, errors, null, depth + 1, keyCounter);
        arr.push(nested.value);
        i = nested.nextIndex;
        continue;
      }

      // Inline mapping item starting on the dash line, e.g. `- name: foo`
      var colonPos = findColonOutsideQuotes(afterDash);
      if (colonPos !== -1 && afterTrim[0] !== '{' && afterTrim[0] !== '[') {
        var syntheticLines = lines.slice();
        var pad = '';
        for (var p = 0; p < baseIndent + 2; p++) pad += ' ';
        syntheticLines[i] = pad + afterDash;
        var mapRes = parseMapping(syntheticLines, i, baseIndent + 2, lineOffset, errors, null, depth + 1, keyCounter);
        arr.push(mapRes.value);
        i = mapRes.nextIndex;
        continue;
      }

      arr.push(parseScalar(afterDash, i + lineOffset, errors, depth + 1));
      i++;
    }

    return { value: arr, nextIndex: i };
  }

  function parseMapping(lines, startIdx, baseIndent, lineOffset, errors, keyLines, depth, keyCounter) {
    var obj = {};
    var i = startIdx;

    while (i < lines.length) {
      var raw = lines[i];
      var trimmedAll = raw.trim();
      var lineNum = i + lineOffset;
      if (trimmedAll === '' || trimmedAll[0] === '#') {
        i++;
        continue;
      }
      if (/^\t/.test(raw)) {
        errors.push(makeError(lineNum, 1, 'tab-indentation', 'Tab characters are not allowed for YAML indentation; use spaces.'));
        i++;
        continue;
      }
      if (trimmedAll === '---' || trimmedAll === '...') {
        errors.push(makeError(lineNum, 1, 'multi-doc', 'Multi-document YAML markers are not supported in frontmatter.'));
        i++;
        continue;
      }
      var ind = countIndent(raw);
      if (ind < baseIndent) break;
      if (ind > baseIndent) {
        errors.push(makeError(lineNum, ind + 1, 'bad-indent', 'Unexpected indentation in YAML mapping (got ' + ind + ' spaces, expected ' + baseIndent + ').'));
        i++;
        continue;
      }

      var content = raw.slice(ind);
      var colonIdx = findColonOutsideQuotes(content);
      if (colonIdx === -1) {
        errors.push(makeError(lineNum, ind + 1, 'missing-colon', 'Expected "key: value" entry in YAML frontmatter.'));
        i++;
        continue;
      }

      var rawKey = content.slice(0, colonIdx).trim();
      var key = (rawKey[0] === '"' || rawKey[0] === "'")
        ? String(parseScalar(rawKey, lineNum, errors, depth + 1))
        : rawKey;

      if (key === '<<') {
        errors.push(makeError(lineNum, ind + 1, 'yaml-merge-key', 'YAML merge keys (<<) are not allowed in strict frontmatter mode.'));
        i++;
        continue;
      }
      if (!isSafeKey(key)) {
        errors.push(makeError(lineNum, ind + 1, 'unsafe-key', 'Disallowed or empty YAML key "' + key + '".'));
        i++;
        continue;
      }
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        errors.push(makeError(lineNum, ind + 1, 'duplicate-key', 'Duplicate key "' + key + '" in YAML frontmatter.'));
        i++;
        continue;
      }
      keyCounter.count++;
      if (keyCounter.count > MAX_KEYS) {
        errors.push(makeError(lineNum, 1, 'max-keys', 'YAML frontmatter exceeds maximum key limit (' + MAX_KEYS + ').'));
        break;
      }
      if (keyLines && depth === 0) {
        keyLines[key] = lineNum;
      }

      var valPart = content.slice(colonIdx + 1);
      var valTrim = stripInlineComment(valPart).trim();

      if (valTrim === '|' || valTrim === '|-' || valTrim === '|+' ||
          valTrim === '>' || valTrim === '>-' || valTrim === '>+') {
        var blockStr = parseBlockString(lines, i + 1, baseIndent, valTrim, lineOffset);
        obj[key] = blockStr.value;
        i = blockStr.nextIndex;
        continue;
      }

      if (valTrim === '') {
        // Peek ahead for nested block or sequence (note: YAML allows sequence at same indent under mapping key)
        var j = i + 1;
        while (j < lines.length && (lines[j].trim() === '' || lines[j].trim()[0] === '#')) {
          j++;
        }
        if (j < lines.length) {
          var nextInd = countIndent(lines[j]);
          var nextTrim = lines[j].slice(nextInd);
          if (nextInd > baseIndent) {
            var nestedVal = parseBlock(lines, j, baseIndent + 1, lineOffset, errors, null, depth + 1, keyCounter);
            obj[key] = nestedVal.value;
            i = nestedVal.nextIndex;
            continue;
          } else if (nextInd === baseIndent && (nextTrim === '-' || nextTrim.indexOf('- ') === 0)) {
            var seqVal = parseSequence(lines, j, baseIndent, lineOffset, errors, null, depth + 1, keyCounter);
            obj[key] = seqVal.value;
            i = seqVal.nextIndex;
            continue;
          }
        }
        obj[key] = null;
        i++;
        continue;
      }

      obj[key] = parseScalar(valPart, lineNum, errors, depth + 1);
      i++;
    }

    return { value: obj, nextIndex: i };
  }

  function parse(text) {
    var input = typeof text === 'string' ? text : '';
    if (input.charCodeAt(0) === 0xFEFF) {
      input = input.slice(1);
    }
    var normalized = input.replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    var lines = normalized.split('\n');

    if (lines.length === 0 || lines[0].trimEnd() !== '---') {
      return {
        hasFrontmatter: false,
        data: {},
        body: normalized,
        rawFrontmatter: '',
        bodyStartLine: 1,
        keyLines: {},
        errors: []
      };
    }

    var closeIdx = -1;
    for (var i = 1; i < lines.length; i++) {
      var trimmed = lines[i].trimEnd();
      if (trimmed === '---' || trimmed === '...') {
        closeIdx = i;
        break;
      }
    }

    if (closeIdx === -1) {
      return {
        hasFrontmatter: true,
        data: {},
        body: '',
        rawFrontmatter: lines.slice(1).join('\n'),
        bodyStartLine: 1,
        keyLines: {},
        errors: [makeError(1, 1, 'unclosed-frontmatter', 'Frontmatter opening "---" is missing a closing "---" delimiter.')]
      };
    }

    var fmLines = lines.slice(1, closeIdx);
    var bodyLines = lines.slice(closeIdx + 1);
    var body = bodyLines.join('\n');
    var errors = [];
    var keyLines = {};
    var keyCounter = { count: 0 };

    var parsed = parseBlock(fmLines, 0, 0, 2, errors, keyLines, 0, keyCounter);
    var data = (parsed && parsed.value && typeof parsed.value === 'object' && !Array.isArray(parsed.value))
      ? parsed.value
      : {};

    if (parsed && parsed.value !== null && (typeof parsed.value !== 'object' || Array.isArray(parsed.value))) {
      errors.push(makeError(2, 1, 'root-not-mapping', 'YAML frontmatter root must be a key: value mapping.'));
    }

    return {
      hasFrontmatter: true,
      data: data,
      body: body,
      rawFrontmatter: fmLines.join('\n'),
      bodyStartLine: closeIdx + 2,
      keyLines: keyLines,
      errors: errors
    };
  }

  function needsYamlQuoting(str) {
    if (str === '') return true;
    if (/^\s|\s$/.test(str)) return true;
    if (/^(?:true|false|null|~|True|False|TRUE|FALSE|NULL)$/i.test(str)) return true;
    if (/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/.test(str)) return true;
    if (/[:#\[\]{}&*!|>'"%@`,?]/.test(str)) return true;
    if (/^[-?](\s|$)/.test(str)) return true;
    return false;
  }

  function formatScalar(val, indent) {
    if (val === null || val === undefined) return 'null';
    if (typeof val === 'boolean' || typeof val === 'number') return String(val);
    var s = String(val);
    if (s.indexOf('\n') !== -1) {
      var pad = '';
      for (var i = 0; i < indent + 2; i++) pad += ' ';
      var lines = s.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
      return '|\n' + lines.map(function (l) { return l === '' ? '' : pad + l; }).join('\n');
    }
    if (needsYamlQuoting(s)) {
      return '"' + s.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\t/g, '\\t') + '"';
    }
    return s;
  }

  function serializeValue(key, val, indent, out) {
    var pad = '';
    for (var i = 0; i < indent; i++) pad += ' ';
    var safeKey = /^[a-zA-Z0-9_-]+$/.test(key) ? key : ('"' + key.replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"');

    if (Array.isArray(val)) {
      if (val.length === 0) {
        out.push(pad + safeKey + ': []');
        return;
      }
      out.push(pad + safeKey + ':');
      for (var a = 0; a < val.length; a++) {
        var item = val[a];
        if (item && typeof item === 'object' && !Array.isArray(item)) {
          var subKeys = Object.keys(item);
          if (subKeys.length === 0) {
            out.push(pad + '  - {}');
          } else {
            var firstK = subKeys[0];
            out.push(pad + '  - ' + firstK + ': ' + formatScalar(item[firstK], indent + 4));
            for (var s = 1; s < subKeys.length; s++) {
              serializeValue(subKeys[s], item[subKeys[s]], indent + 4, out);
            }
          }
        } else {
          out.push(pad + '  - ' + formatScalar(item, indent + 2));
        }
      }
      return;
    }

    if (val && typeof val === 'object') {
      var keys = Object.keys(val);
      if (keys.length === 0) {
        out.push(pad + safeKey + ': {}');
        return;
      }
      out.push(pad + safeKey + ':');
      for (var k = 0; k < keys.length; k++) {
        serializeValue(keys[k], val[keys[k]], indent + 2, out);
      }
      return;
    }

    out.push(pad + safeKey + ': ' + formatScalar(val, indent));
  }

  function serialize(data, body) {
    var out = ['---'];
    if (data && typeof data === 'object' && !Array.isArray(data)) {
      var keys = Object.keys(data);
      for (var i = 0; i < keys.length; i++) {
        if (isSafeKey(keys[i])) {
          serializeValue(keys[i], data[keys[i]], 0, out);
        }
      }
    }
    out.push('---');
    var cleanBody = typeof body === 'string' ? body.replace(/\r\n/g, '\n') : '';
    if (cleanBody) {
      if (cleanBody[0] !== '\n') {
        out.push('');
      }
      out.push(cleanBody.replace(/^\n+/, ''));
    }
    return out.join('\n');
  }

  return {
    parse: parse,
    serialize: serialize,
    isSafeKey: isSafeKey
  };
}));
