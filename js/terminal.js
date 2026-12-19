'use strict';
/* ============================================================
   TERMINAL: a small pretend shell on xterm.js (loaded from a CDN by terminal.html).
   Commands: help, about, echo, clear, whoami, pwd, exit, ls, cat, fastfetch. Tab completes, the up / down arrows browse the history.
   The texts come from SITE.terminal in js/config.js, the email and GitHub details from the platforms in js/config.js,
   and the colours from the design tokens in css/base.css, so the page matches the rest of the site.
   Needs xterm.js and its fit addon, js/config.js, js/config.js, js/utils.js and js/chrome.js.
   ============================================================ */
{
  const T = SITE.terminal, M = T.messages;
  const pageTitle = `${T.title} · ${SITE.title}`;                      // keep in line with tools/sync-meta.js
  applyMeta(pageTitle, fmt(T.description, { name: SITE.name }));
  $('pageTitle').textContent = pageTitle;
  $('skipLink').textContent = T.skipLabel; $('srHelp').textContent = T.srHelp;

  // ---- the terminal itself ----
  const token = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const term = new Terminal({
    cursorBlink: !REDUCED_MOTION,
    fontSize: innerWidth < 700 ? 13 : 16,                              // smaller on phones, so that more columns fit
    fontFamily: '"Cascadia Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace',   // an explicit stack: the boxes of the fastfetch card need box-drawing glyphs of equal width
    theme: { background: token('--bg'), foreground: token('--sand'), cursor: token('--glow') }
  });
  const fitAddon = new FitAddon.FitAddon();
  term.loadAddon(fitAddon);
  term.open($('terminal'));
  fitAddon.fit();
  let fitQueued = false;                                               // the browser can fire many resize events (e.g. a phone's keyboard opening): fit once per frame
  addEventListener('resize', () => { if (!fitQueued) { fitQueued = true; requestAnimationFrame(() => { fitQueued = false; fitAddon.fit(); }); } });
  if (matchMedia('(pointer: fine)').matches) term.focus();             // ready to type on a computer (on a phone this would pop the keyboard open)

  // ---- details from the configs ----
  const platform = icon => SITE.contact.platforms.find(p => p.icon === icon);
  const emailAddress = () => { const p = platform('email'); return p && (p.handle || p.href.replace(/^mailto:/i, '')); };
  const githubUrl = () => { const p = platform('github'); return p && p.href; };
  const githubUsername = () => {
    const p = platform('github');
    if (!p) return null;
    try { return new URL(p.href).pathname.split('/').filter(Boolean)[0] || p.handle; }
    catch { return p.handle; }
  };

  let command = '';                                                    // what is being typed

  /** Writes lines on new lines of the terminal. */
  const print = (...lines) => term.write('\r\n' + lines.join('\r\n'));
  const go = url => { location.href = url; };

  // ---- files for `ls` and `cat`: name → what happens ----
  const resumeLink = SITE.nav.links.find(link => /\.pdf$/i.test(link.href));   // the resume is the top-bar link that points to a PDF
  const FILES = {
    ...(resumeLink && { [resumeLink.href.split('/').pop()]: () => go(resumeLink.href) }),
    'projects.txt': () => (githubUrl() ? go(githubUrl()) : print(M.noGithub)),
    'contact.txt': () => {
      const lines = [];
      if (emailAddress()) lines.push(fmt(M.mail, { email: emailAddress() }));
      if (githubUsername()) lines.push(fmt(M.github, { username: githubUsername() }));
      print(...(lines.length ? lines : [M.noContact]));
    }
  };

  // ---- age (for the fastfetch card), from SITE.about.birthdate ----
  const daysSince = date => {
    const from = new Date(date), today = new Date();
    from.setHours(0, 0, 0, 0); today.setHours(0, 0, 0, 0);
    return Math.floor((today - from) / 864e5);                         // 864e5 = milliseconds in a day
  };
  const yearsSince = date => {                                         // whole years, like an age
    const born = new Date(date), today = new Date();
    const birthdayPassed = today.getMonth() > born.getMonth() || (today.getMonth() === born.getMonth() && today.getDate() >= born.getDate());
    return today.getFullYear() - born.getFullYear() - (birthdayPassed ? 0 : 1);
  };
  /** The text for {age} in the card, or null when the config has no valid birthdate. */
  function ageText() {
    const date = SITE.about && SITE.about.birthdate;
    return date && !isNaN(new Date(date)) ? `${daysSince(date)} days ( roughly ${yearsSince(date)} years )` : null;
  }

  // ---- the fastfetch card: a picture on the left, boxes of facts on the right (the picture is left out on narrow screens) ----
  const ART = [
    '         \x1b[90m #####',
    '         \x1b[90m#######',
    '         \x1b[90m##\x1b[37mO\x1b[90m#\x1b[37mO\x1b[90m##',
    '         \x1b[90m#\x1b[33m#####\x1b[90m#',
    '       \x1b[90m##\x1b[37m##\x1b[33m###\x1b[37m##\x1b[90m##',
    '      \x1b[90m#\x1b[37m##########\x1b[90m##',
    '     \x1b[90m#\x1b[37m############\x1b[90m##',
    '     \x1b[90m#\x1b[37m############\x1b[90m###',
    '    \x1b[33m##\x1b[90m#\x1b[37m###########\x1b[90m##\x1b[33m#',
    '  \x1b[33m######\x1b[90m#\x1b[37m#######\x1b[90m#\x1b[33m######',
    '  \x1b[33m#######\x1b[90m#\x1b[37m#####\x1b[90m#\x1b[33m#######',
    '    \x1b[33m#####\x1b[90m#######\x1b[33m#####\x1b[m\x1b[m'
  ];
  const ART_WIDTH = 29, BOX_WIDTH = 52;                                // columns taken by the picture (with a gap), and the boxes' inner width
  // ANSI colour codes used below: 90 = grey, 37 = light grey, 33 = yellow, 1;32 = bold green, 1;34 = bold blue, 0 / (none) = reset
  const ansi = (code, text) => `\x1b[${code}m${text}\x1b[m`;           // text in a colour (90 = grey, 37 = light)
  const visibleLength = text => text.replace(/\x1b\[[0-9;]*m/g, '').length;

  /** The boxes from SITE.terminal.fetch as lines of text. Rows that need an age are skipped when there is none. */
  function fetchBoxes(width) {
    const age = ageText(), lines = [];
    for (const box of T.fetch) {
      const rows = box.rows.filter(([, value]) => age || !value.includes('{age}'));
      if (!rows.length) continue;
      const free = Math.max(0, width - box.title.length), left = Math.floor(free / 2);
      lines.push(ansi(90, '┌' + '─'.repeat(left) + box.title + '─'.repeat(free - left) + '┐'));
      for (const [label, value] of rows) lines.push(`${ansi(37, '│ ├' + label)}: ${value.replace('{age}', age)}`);
      lines.push(ansi(90, '└' + '─'.repeat(width) + '┘'));
    }
    return lines;
  }

  function printFetch() {
    const withArt = term.cols >= ART_WIDTH + BOX_WIDTH + 4;
    const boxes = fetchBoxes(withArt ? BOX_WIDTH : Math.max(10, Math.min(BOX_WIDTH, term.cols - 2)));
    const lines = !withArt ? boxes : Array.from({ length: Math.max(ART.length, boxes.length) }, (_, i) => {
      const art = ART[i] ?? '';
      return art + ' '.repeat(ART_WIDTH - visibleLength(art)) + (boxes[i] ?? '');
    });
    term.write('\r\n' + lines.join('\x1b[m\r\n') + '\x1b[m\r\n');
  }

  const has = (object, key) => Object.prototype.hasOwnProperty.call(object, key);   // (Object.hasOwn needs Safari 15.4 / Chrome 93)

  // ---- commands (the order here is the order `help` lists them in) ----
  const COMMANDS = {
    help: () => print(fmt(M.help, { commands: Object.keys(COMMANDS).join(', ') }), M.helpExit),
    about: () => print(T.about),
    echo: args => print(args.join(' ')),
    clear: () => term.clear(),
    whoami: () => print(`${SITE.name}, ${T.tagline}`),
    pwd: () => print(`/home/${T.username}`),
    exit: () => { print(M.exiting); go('index.html'); },
    ls: () => print(Object.keys(FILES).join('    ')),
    cat: ([file]) => {
      if (!file) print(M.catUsage);
      else if (has(FILES, file)) FILES[file]();
      else print(fmt(M.catMissing, { file }));
    },
    fastfetch: printFetch
  };

  function runCommand(line) {
    const [name, ...args] = line.trim().split(/\s+/);                 // any run of spaces separates the words
    if (name === '') return;
    if (has(COMMANDS, name)) COMMANDS[name](args);
    else print(fmt(M.notFound, { name }));
  }

  const PROMPT = `\x1b[1;32m${T.username}@${T.hostname}\x1b[0m:\x1b[1;34m~\x1b[0m$ `;   // coloured prompt
  const PROMPT_LENGTH = `${T.username}@${T.hostname}:~$ `.length;                              // the same, as the columns it takes on screen
  const prompt = () => term.write('\r\n' + PROMPT);

  // ---- history: kept in localStorage, so it survives leaving the page (exit, cat resume.pdf, reload) ----
  const HISTORY_KEY = 'portfolio:terminal-history', HISTORY_MAX = 100;
  const CONTROL_CHARS = /[\x00-\x1f\x7f]/g;

  function loadHistory() {
    try {
      const saved = JSON.parse(localStorage.getItem(HISTORY_KEY));
      // keep only strings, without control characters, so that nothing odd can be replayed into the terminal
      if (Array.isArray(saved)) return saved.filter(entry => typeof entry === 'string').map(entry => entry.replace(CONTROL_CHARS, '')).slice(-HISTORY_MAX);
    } catch { /* storage unavailable or corrupted: start with an empty history */ }
    return [];
  }
  const cmdHistory = loadHistory();
  let historyIndex = cmdHistory.length;
  let draft = '';                                                      // what was being typed when you started browsing the history

  function addToHistory(line) {
    line = line.trim();
    if (line === '' || line === cmdHistory[cmdHistory.length - 1]) return;   // skip blanks and immediate repeats (like bash's ignoredups)
    cmdHistory.push(line);
    if (cmdHistory.length > HISTORY_MAX) cmdHistory.shift();
    try { localStorage.setItem(HISTORY_KEY, JSON.stringify(cmdHistory)); } catch { /* ignore */ }
  }

  /** Erases what is typed and types something else instead. A long input wraps onto several screen rows, and a backspace cannot step back
      over a row break; so: go to the first row of the input, wipe from there down, and write the prompt and the new text again. */
  function replaceCommand(text) {
    const rowsAbove = Math.max(0, Math.floor((PROMPT_LENGTH + command.length - 1) / term.cols));
    term.write('\r' + '\x1b[A'.repeat(rowsAbove) + '\x1b[J' + PROMPT + text);
    command = text;
  }

  // ---- tab completion: command names for the first word, file names after `cat` ----
  let tabCount = 0;                                                    // Tab presses in a row (the second one lists the options)
  const commonPrefix = list => list.reduce((prefix, item) => { while (!item.startsWith(prefix)) prefix = prefix.slice(0, -1); return prefix; });

  function complete() {
    const parts = command.split(' '), word = parts[parts.length - 1];  // the word being completed ('' right after a space)
    let options = [];
    if (parts.length === 1) options = Object.keys(COMMANDS);
    else if (parts.length === 2 && parts[0] === 'cat') options = Object.keys(FILES);

    const matches = options.filter(option => option.startsWith(word)).sort();   // listed alphabetically, like bash
    if (matches.length === 0) return;

    const single = matches.length === 1;                               // one possibility: finish the word and add a space
    const common = commonPrefix(matches);
    if (single || common.length > word.length) {
      const added = common.slice(word.length) + (single ? ' ' : '');
      command += added; term.write(added); tabCount = 0;
      return;
    }
    // several possibilities and nothing more can be added: a second Tab in a row lists them
    if (++tabCount >= 2) {
      term.write('\r\n' + matches.join('    '));
      prompt(); term.write(command);
      tabCount = 0;
    }
  }

  // ---- input ----
  // It arrives through onData (not onKey), so pasted text, phone keyboards and IME input all work.
  // A key press is a short string: '\r' Enter, '\x7f' Backspace, '\t' Tab, '\x1b[A' / '\x1b[B' the arrows (the '\x1bO…' forms are sent in application-cursor mode).
  // Any other sequence starting with ESC (Home, Delete, F-keys, Alt+key ...) is ignored; other text is typed, with control characters removed.
  term.onData(data => {
    if (data !== '\t') tabCount = 0;                                   // any other key ends a run of Tab presses

    if (data === '\r') {
      addToHistory(command);
      historyIndex = cmdHistory.length; draft = '';
      runCommand(command);
      command = '';
      prompt();
    } else if (data === '\x7f') {
      if (command.length > 0) {
        if (PROMPT_LENGTH + command.length < term.cols) { command = command.slice(0, -1); term.write('\b \b'); }   // the simple case: still on the first row, away from the edge
        else replaceCommand(command.slice(0, -1));                                                                   // at or past a row break: redraw
      }
    } else if (data === '\x1b[A' || data === '\x1bOA') {              // up: an older command
      if (historyIndex > 0) {
        if (historyIndex === cmdHistory.length) draft = command;       // remember what was being typed
        replaceCommand(cmdHistory[--historyIndex]);
      }
    } else if (data === '\x1b[B' || data === '\x1bOB') {              // down: a newer command, then back to what was being typed
      if (historyIndex < cmdHistory.length - 1) replaceCommand(cmdHistory[++historyIndex]);
      else if (historyIndex === cmdHistory.length - 1) { historyIndex = cmdHistory.length; replaceCommand(draft); }
    } else if (data === '\t') {
      complete();
    } else if (!data.startsWith('\x1b')) {
      const text = data.replace(CONTROL_CHARS, '');                    // ordinary characters only (this also makes a paste safe)
      if (text) { command += text; term.write(text); }
    }
  });

  // ---- greeting ----
  term.write('\r\n' + [
    '╻ ╻┏━╸╻  ┏━╸┏━┓┏┳┓┏━╸╻',
    '┃╻┃┣╸ ┃  ┃  ┃ ┃┃┃┃┣╸ ╹',
    '┗┻┛┗━╸┗━╸┗━╸┗━┛╹ ╹┗━╸╹'
  ].join('\r\n') + '\r\n');
  if (term.cols >= 82) term.write('\r\n' + [                           // (this banner is 80 columns wide: left out on narrow screens)
    '╺┳╸╻ ╻╻┏━┓   ╻┏━┓   ┏━┓   ╺┳╸┏━╸┏━┓┏┳┓╻┏┓╻┏━┓╻     ┏━╸┏┳┓╻ ╻╻  ┏━┓╺┳╸┏━┓┏━┓',
    ' ┃ ┣━┫┃┗━┓   ┃┗━┓   ┣━┫    ┃ ┣╸ ┣┳┛┃┃┃┃┃┗┫┣━┫┃     ┣╸ ┃┃┃┃ ┃┃  ┣━┫ ┃ ┃ ┃┣┳┛',
    ' ╹ ╹ ╹╹┗━┛   ╹┗━┛   ╹ ╹    ╹ ┗━╸╹┗╸╹ ╹╹╹ ╹╹ ╹┗━╸   ┗━╸╹ ╹┗━┛┗━╸╹ ╹ ╹ ┗━┛╹┗╸ ┛'
  ].join('\r\n') + '\r\n');
  printFetch();
  term.write(T.intro);
  prompt();
}
