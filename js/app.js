/* CSAPP 交互教材 — 应用逻辑 */
(function () {
  'use strict';

  var CH = window.CHAPTERS || [];
  var KEY = 'csapp-book-v1';
  var state = { done: {}, quiz: {}, last: null, seen: {} };
  try {
    var raw = localStorage.getItem(KEY);
    if (raw) {
      var p = JSON.parse(raw);
      state.done = p.done || {};
      state.quiz = p.quiz || {};
      state.last = p.last || null;
      state.seen = p.seen || {};
    }
  } catch (e) { /* ignore */ }

  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {}
  }

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  function chById(id) { for (var i = 0; i < CH.length; i++) if (CH[i].id === id) return CH[i]; return null; }

  /* ---------------- 目录 ---------------- */
  function progress() {
    var n = 0;
    CH.forEach(function (c) { if (state.done[c.id]) n++; });
    return { n: n, total: CH.length, pct: Math.round(n / CH.length * 100) };
  }

  function renderTOC(activeId) {
    var html = '<button class="toc-home' + (activeId === 'home' ? ' active' : '') + '" data-go="#/home">'
      + '<span class="toc-num">00</span><span class="toc-name">学习导览</span></button>';
    CH.forEach(function (c) {
      var act = c.id === activeId;
      html += '<button class="toc-ch' + (act ? ' active' : '') + (state.done[c.id] ? ' is-done' : '') + '" data-go="#/' + c.id + '">'
        + '<span class="toc-num">' + String(c.num).padStart(2, '0') + '</span>'
        + '<span class="toc-name">' + esc(c.title) + '</span>'
        + '<span class="toc-done"></span></button>';
      if (act) {
        html += '<div class="toc-sub">';
        (c.sections || []).forEach(function (s) {
          html += '<button data-go="#/' + c.id + '/' + s.id + '">' + esc(s.title) + '</button>';
        });
        html += '<button data-go="#/' + c.id + '/terms">关键术语</button>';
        html += '<button data-go="#/' + c.id + '/quiz">随堂测验</button></div>';
      }
    });
    $('#toc').innerHTML = html;
    $$('#toc [data-go]').forEach(function (b) {
      b.addEventListener('click', function () {
        location.hash = b.getAttribute('data-go');
        closeSidebar();
      });
    });
  }

  function renderProgress() {
    var p = progress();
    $('#progPct').textContent = p.pct + '%';
    $('#progLabel').textContent = '已完成 ' + p.n + ' / ' + p.total + ' 章';
    var C = 2 * Math.PI * 16;
    var fg = $('#ringFg');
    fg.setAttribute('stroke-dasharray', C.toFixed(2));
    fg.setAttribute('stroke-dashoffset', (C * (1 - p.pct / 100)).toFixed(2));
  }

  /* ---------------- 区块渲染 ---------------- */
  function inline(s) {
    // **粗体** 与 `行内代码`
    return String(s || '')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/`([^`]+)`/g, function (_, c) {
        return '<code class="inl">' + esc(c) + '</code>';
      });
  }

  function blockHTML(b, ch) {
    switch (b.t) {
      case 'p':
        return '<p>' + inline(b.html) + '</p>';
      case 'h':
        return '<h3>' + esc(b.text) + '</h3>';
      case 'ul':
        return '<ul>' + b.items.map(function (i) { return '<li>' + inline(i) + '</li>'; }).join('') + '</ul>';
      case 'ol':
        return '<ol>' + b.items.map(function (i) { return '<li>' + inline(i) + '</li>'; }).join('') + '</ol>';
      case 'code':
        return '<div class="codeblock"><div class="cb-head"><span class="cb-lang">' + esc(b.lang || 'text') + '</span>'
          + (b.title ? '<span class="cb-title">' + esc(b.title) + '</span>' : '') + '</div>'
          + '<pre><code>' + esc(b.code) + '</code></pre></div>';
      case 'table':
        return '<div class="table-wrap"><table><thead><tr>'
          + b.head.map(function (h) { return '<th>' + inline(h) + '</th>'; }).join('')
          + '</tr></thead><tbody>'
          + b.rows.map(function (r) {
            return '<tr>' + r.map(function (c) { return '<td>' + inline(c) + '</td>'; }).join('') + '</tr>';
          }).join('')
          + '</tbody></table></div>'
          + (b.caption ? '<p class="dim" style="font-size:12px;margin:-8px 0 14px">' + inline(b.caption) + '</p>' : '');
      case 'note':
        return '<div class="callout ' + (b.kind || 'key') + '">'
          + (b.title ? '<div class="co-title">' + esc(b.title) + '</div>' : '')
          + '<p>' + inline(b.html) + '</p></div>';
      case 'fig':
        return '<figure class="figure">' + b.svg
          + (b.caption ? '<figcaption>' + inline(b.caption) + '</figcaption>' : '') + '</figure>';
      case 'demo': {
        var i = b.i || 0;
        return '<div class="demo" data-demo="' + i + '"><div class="demo-head">'
          + '<span class="demo-badge">交互</span><span class="demo-title">'
          + esc((ch.demo[i] && ch.demo[i].title) || '交互演示') + '</span></div>'
          + '<div class="demo-body"></div></div>';
      }
      default:
        return '';
    }
  }

  function sectionHTML(s, ch, idx) {
    return '<section class="sec" id="' + s.id + '" data-sec="' + s.id + '">'
      + '<h2><span class="s-num">' + (idx != null ? String(ch.num) + '.' + (idx + 1) : '§') + '</span>' + esc(s.title) + '</h2>'
      + '<div class="prose">' + s.blocks.map(function (b) { return blockHTML(b, ch); }).join('') + '</div>'
      + '</section>';
  }

  function termsHTML(ch) {
    return '<section class="sec" id="terms" data-sec="terms"><h2><span class="s-num">§</span>关键术语</h2>'
      + '<div class="prose"><p>这些词会在后续章节反复出现，建议先在脑中建立一句话定义。</p></div>'
      + '<div class="terms-grid">' + ch.terms.map(function (t) {
        return '<div class="term-card"><div><span class="tc-name">' + esc(t.term) + '</span>'
          + (t.en ? '<span class="tc-en">' + esc(t.en) + '</span>' : '') + '</div>'
          + '<div class="tc-def">' + inline(t.def) + '</div></div>';
      }).join('') + '</div></section>';
  }

  function quizHTML(ch) {
    var rec = state.quiz[ch.id];
    return '<section class="sec" id="quiz" data-sec="quiz"><h2><span class="s-num">§</span>随堂测验</h2>'
      + '<div class="prose"><p>选中即判分，答错也会给出解释——先想清楚再点。</p></div>'
      + '<div class="quiz" data-ch="' + ch.id + '">'
      + '<div class="quiz-bar"><span>本卷成绩 <b class="q-score">' + (rec ? rec.correct + ' / ' + rec.total : '— / ' + ch.quiz.length) + '</b></span>'
      + '<button class="btn sm" data-quiz-reset>重做</button></div>'
      + ch.quiz.map(function (q, qi) {
        return '<div class="q" data-q="' + qi + '"><div class="q-head"><span class="q-num">Q' + (qi + 1) + '</span>'
          + '<div class="q-text">' + inline(q.q) + '</div></div><div class="q-opts">'
          + q.opts.map(function (o, oi) {
            return '<button class="opt" data-a="' + oi + '"><span class="opt-key">' + 'ABCD'[oi] + '</span>'
              + '<span class="opt-text">' + inline(o) + '</span></button>';
          }).join('') + '</div>'
          + '<div class="q-exp" hidden><span class="exp-tag">解析</span>' + inline(q.exp) + '</div></div>';
      }).join('') + '</div></section>';
  }

  function navHTML(ch) {
    var i = CH.indexOf(ch);
    var prev = i > 0 ? CH[i - 1] : null;
    var next = i < CH.length - 1 ? CH[i + 1] : null;
    var h = '<div class="ch-nav">';
    h += prev ? '<a href="#/' + prev.id + '"><div class="nav-l">← 上一章</div><div class="nav-t">' + esc(prev.title) + '</div></a>' : '<div class="spacer"></div>';
    h += next ? '<a class="next" href="#/' + next.id + '"><div class="nav-l">下一章 →</div><div class="nav-t">' + esc(next.title) + '</div></a>'
      : '<a class="next" href="#/home"><div class="nav-l">完成 →</div><div class="nav-t">返回学习导览</div></a>';
    return h + '</div>';
  }

  /* ---------------- 章节渲染 ---------------- */
  function renderChapter(ch, sec) {
    var html = '<div class="ch-head"><div class="ch-eyebrow"><span class="ch-num">' + ch.num + '</span>'
      + '<span>CHAPTER ' + String(ch.num).padStart(2, '0') + ' · ' + ch.minutes + ' MIN</span></div>'
      + '<h1>' + esc(ch.title) + '</h1>'
      + '<p class="ch-sub">' + inline(ch.subtitle) + '</p>'
      + '<p class="ch-lead">' + inline(ch.lead) + '</p>';
    if (ch.objectives && ch.objectives.length) {
      html += '<div class="objectives"><h4>学完这一章，你应当能够</h4><ol>'
        + ch.objectives.map(function (o) { return '<li>' + inline(o) + '</li>'; }).join('') + '</ol></div>';
    }
    html += '</div>';

    ch.sections.forEach(function (s, i) { html += sectionHTML(s, ch, i); });
    if (ch.terms && ch.terms.length) html += termsHTML(ch);
    if (ch.takeaway && ch.takeaway.length) {
      html += '<section class="sec" id="takeaway" data-sec="takeaway"><h2><span class="s-num">§</span>本章要点回顾</h2>'
        + '<div class="prose"><ol>' + ch.takeaway.map(function (t) { return '<li>' + inline(t) + '</li>'; }).join('') + '</ol></div></section>';
    }
    html += quizHTML(ch);
    html += navHTML(ch);

    var page = $('#page');
    page.innerHTML = html;

    // 挂载演示
    $$('.demo[data-demo]', page).forEach(function (el) {
      var idx = parseInt(el.getAttribute('data-demo'), 10) || 0;
      var d = ch.demo && ch.demo[idx];
      if (!d) return;
      try { d.mount($('.demo-body', el)); } catch (err) {
        $('.demo-body', el).innerHTML = '<p class="dim">演示加载失败：' + esc(err.message) + '</p>';
      }
    });

    bindQuiz(ch);
    buildOutline(ch, sec);
    updateDoneBtn(ch);
    $('#crumb').innerHTML = '<span>' + esc(ch.title) + '</span>';

    requestAnimationFrame(function () {
      var sc = document.querySelector('.app');
      try { sc.focus({ preventScroll: true }); } catch (e) { }
      if (sec) {
        var t = document.getElementById(sec);
        if (t) {
          var y = t.getBoundingClientRect().top - sc.getBoundingClientRect().top + sc.scrollTop - 68;
          sc.scrollTo(0, Math.max(0, y));
          return;
        }
      }
      sc.scrollTo(0, 0);
    });
  }

  /* ---------------- 测验 ---------------- */
  function bindQuiz(ch) {
    var wrap = $('.quiz[data-ch="' + ch.id + '"]');
    if (!wrap) return;
    var qs = $$('.q', wrap);

    function updateScore() {
      var rec = state.quiz[ch.id];
      $('.q-score', wrap).textContent = rec ? rec.correct + ' / ' + rec.total : '— / ' + ch.quiz.length;
    }

    qs.forEach(function (qEl, qi) {
      var opts = $$('.opt', qEl);
      opts.forEach(function (o) {
        o.addEventListener('click', function () {
          if (qEl.dataset.answered) return;
          qEl.dataset.answered = '1';
          var pick = parseInt(o.getAttribute('data-a'), 10);
          var q = ch.quiz[qi];
          opts.forEach(function (x) { x.classList.add('locked'); });
          opts[q.a].classList.add('correct');
          if (pick !== q.a) o.classList.add('wrong');
          $('.q-exp', qEl).hidden = false;
          $('.q-num', qEl).style.background = pick === q.a ? 'var(--green)' : 'var(--red)';
          var rec = state.quiz[ch.id] || { correct: 0, total: ch.quiz.length };
          rec.total = ch.quiz.length;
          if (pick === q.a) rec.correct++;
          state.quiz[ch.id] = rec;
          save(); updateScore();
          if (rec.correct === rec.total && !state.done[ch.id]) {
            state.done[ch.id] = true; save(); renderProgress(); renderTOC(ch.id); updateDoneBtn(ch);
          }
        });
      });
    });

    var rb = $('[data-quiz-reset]', wrap);
    if (rb) rb.addEventListener('click', function () {
      delete state.quiz[ch.id]; save();
      renderChapter(ch, 'quiz');
    });
  }

  function updateDoneBtn(ch) {
    var b = $('#doneBtn');
    b.textContent = state.done[ch.id] ? '✓ 已完成本章' : '标记本章完成';
    b.classList.toggle('on', !!state.done[ch.id]);
  }

  /* ---------------- 右侧大纲 ---------------- */
  var spySections = [];
  function buildOutline(ch, sec) {
    var items = ch.sections.map(function (s, i) {
      return { id: s.id, label: String(ch.num) + '.' + (i + 1) + ' ' + s.title };
    });
    items.push({ id: 'terms', label: '关键术语' });
    if (ch.takeaway) items.push({ id: 'takeaway', label: '要点回顾' });
    items.push({ id: 'quiz', label: '随堂测验' });
    spySections = items.map(function (i) { return i.id; });
    $('#outline').innerHTML = items.map(function (i) {
      return '<button data-go="#/' + ch.id + '/' + i.id + '" title="' + esc(i.label) + '">' + esc(i.label) + '</button>';
    }).join('');
    $('#rail').style.display = '';
    $$('#outline button').forEach(function (b) {
      b.addEventListener('click', function () { location.hash = b.getAttribute('data-go'); });
    });
  }

  var spyTick = false;
  function spy() {
    if (spyTick || !spySections.length) return;
    spyTick = true;
    requestAnimationFrame(function () {
      spyTick = false;
      var sc = document.querySelector('.app');
      var line = sc.getBoundingClientRect().top + 96;
      var active = spySections[0];
      spySections.forEach(function (id) {
        var el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) active = id;
      });
      $$('#outline button').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-go').indexOf('/' + active) > -1);
      });
    });
  }

  /* ---------------- 首页 ---------------- */
  function homeHTML() {
    var p = progress();
    var cards = CH.map(function (c) {
      return '<a class="ch-card' + (state.done[c.id] ? ' is-done' : '') + '" href="#/' + c.id + '">'
        + '<div class="cc-num">CH ' + String(c.num).padStart(2, '0') + '</div>'
        + '<div class="cc-title">' + esc(c.title) + '</div>'
        + '<div class="cc-sub">' + esc(c.subtitle) + '</div>'
        + '<div class="cc-done">' + (state.done[c.id] ? '✓' : '') + '</div></a>';
    }).join('');

    var resume = state.last && chById(state.last) ? chById(state.last) : CH[0];

    return '<div class="hero"><div class="hero-kicker">Computer Systems · A Programmer\'s Perspective</div>'
      + '<h1>深入理解计算机系统<br>交互式学习手册</h1>'
      + '<p>从一串比特开始，一路走到并发服务器。这本小教材按「数据 → 指令 → 硬件 → 存储 → 构建 → 运行 → 抽象 → 通信 → 并发」的顺序组织十章，每章都有图示、可动手的演示和即时判分的测验。</p>'
      + '<p class="dim" style="font-size:13px">当前进度 <b>' + p.pct + '%</b>（' + p.n + '/' + p.total + ' 章）。'
      + '从<a href="#/' + resume.id + '">第 ' + resume.num + ' 章 · ' + esc(resume.title) + '</a>继续。</p>'
      + '</div>'
      + '<figure class="figure" style="margin-top:22px">' + roadmapSVG() + '<figcaption>四组内容由浅入深：先把数据与指令说清楚，再看处理器与存储如何执行它们，然后是程序如何被构建、装载与运行，最后是跨网络与并发。组内箭头表示直接依赖，逐组向下推进即可。</figcaption></figure>'
      + '<div class="home-grid">' + cards + '</div>'
      + '<h3 style="margin:26px 0 6px;font-size:15px">怎么用这本书</h3>'
      + '<div class="usage">'
      + '<div><b>按章推进</b>每章 3–6 节，先读概念，再动手拖演示，最后做测验。测验全对会自动记为完成。</div>'
      + '<div><b>随时检索</b>按 <kbd>/</kbd> 或点左上角搜索框，可以搜概念、术语、指令名。</div>'
      + '<div><b>进度留存</b>完成状态和成绩存在浏览器本地；左下角可一键重置。</div>'
      + '<div><b>快捷键</b><kbd>←</kbd> <kbd>→</kbd> 翻章，<kbd>/</kbd> 搜索，<kbd>Esc</kbd> 关闭。</div>'
      + '</div>'
      + '<p class="dim" style="font-size:11.5px;line-height:1.75;margin-top:16px">本教材按《深入理解计算机系统》（CSAPP）的教学主线编写，示例代码面向 x86-64 / Linux；Y86-64、RIO 等为教材中的教学抽象。每章末尾的测验只覆盖该章核心结论，建议配合真实代码与调试器实践。</p>';
  }

  function roadmapSVG() {
    var bands = [
      { label: '程序与数据', y: 22, items: [[1, '数据的表示'], [2, '机器级代码']] },
      { label: '执行与存储', y: 82, items: [[3, '处理器体系结构'], [4, '存储器层次']] },
      { label: '构建与运行', y: 142, items: [[5, '链接'], [6, '异常控制流'], [7, '虚拟内存'], [8, '系统级 I/O']] },
      { label: '通信与并发', y: 202, items: [[9, '网络编程'], [10, '并发编程']] }
    ];
    var s = '<svg viewBox="0 0 680 252" width="680" role="img" aria-label="十章学习路径">';
    s += '<defs><marker id="ar" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto">'
      + '<path d="M0 0 L7 3.5 L0 7 z" fill="#9fb0c0"/></marker></defs>';

    bands.forEach(function (b) {
      var n = b.items.length;
      var startX = 96, gap = n > 2 ? 16 : 26;
      var w = Math.min(190, (680 - startX - 8 - gap * (n - 1)) / n);
      s += '<text x="8" y="' + (b.y + 21) + '" font-size="10" fill="#8b959f">' + b.label + '</text>';
      s += '<line x1="8" y1="' + (b.y + 28) + '" x2="' + (startX - 8) + '" y2="' + (b.y + 28) + '" stroke="#e3e0d6"/>';
      b.items.forEach(function (it, i) {
        var x = startX + i * (w + gap);
        s += '<g><rect x="' + x + '" y="' + b.y + '" width="' + w + '" height="38" rx="7" fill="#fff" stroke="#d3dde6"/>'
          + '<rect x="' + x + '" y="' + b.y + '" width="3" height="38" rx="1.5" fill="#2f6da3"/>'
          + '<text x="' + (x + 12) + '" y="' + (b.y + 15) + '" font-size="9" fill="#8b959f" font-family="ui-monospace,Consolas,monospace">CH ' + String(it[0]).padStart(2, '0') + '</text>'
          + '<text x="' + (x + 12) + '" y="' + (b.y + 30) + '" font-size="12" fill="#25303a">' + it[1] + '</text></g>';
        if (i < n - 1) {
          s += '<line x1="' + (x + w + 3) + '" y1="' + (b.y + 19) + '" x2="' + (x + w + gap - 4) + '" y2="' + (b.y + 19) + '" stroke="#9fb0c0" stroke-width="1.3" marker-end="url(#ar)"/>';
        }
      });
    });
    s += '</svg>';
    return s;
  }

  /* ---------------- 路由 ---------------- */
  function parseHash() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    var parts = h.split('/');
    var id = parts[0] || 'home';
    return { id: id, sec: parts[1] || '' };
  }

  function render() {
    var r = parseHash();
    if (r.id === 'home') {
      $('#page').innerHTML = homeHTML();
      $('#outline').innerHTML = '';
      $('#crumb').innerHTML = '<span>学习导览</span>';
      $('#rail').style.display = 'none';
      $('#doneBtn').style.visibility = 'hidden';
      document.querySelector('.app').scrollTo(0, 0);
      spySections = [];
      renderTOC('home');
    } else {
      var ch = chById(r.id);
      if (!ch) { location.hash = '#/home'; return; }
      state.last = ch.id; save();
      $('#doneBtn').style.visibility = '';
      renderChapter(ch, r.sec);
      renderTOC(ch.id);
    }
    renderProgress();
  }

  /* ---------------- 搜索 ---------------- */
  var INDEX = null;
  function plain(v) {
    return String(v || '').replace(/<[^>]+>/g, ' ').replace(/`/g, '').replace(/\s+/g, ' ').trim();
  }
  function blocksText(blocks) {
    return (blocks || []).map(function (b) {
      var out = [];
      if (b.html) out.push(plain(b.html));
      if (b.text) out.push(plain(b.text));
      if (b.items) out.push(b.items.map(plain).join(' '));
      if (b.caption) out.push(plain(b.caption));
      if (b.rows) b.rows.forEach(function (r) { out.push(r.map(plain).join(' ')); });
      return out.join(' ');
    }).join(' ');
  }
  function buildIndex() {
    INDEX = [];
    CH.forEach(function (c) {
      INDEX.push({ type: '章节', ch: c.id, chLabel: '第' + c.num + '章', title: c.title, body: plain(c.subtitle) + ' ' + plain(c.lead) + ' ' + (c.tags || []).join(' '), hash: '#/' + c.id + '' });
      (c.sections || []).forEach(function (s) {
        INDEX.push({ type: '小节', ch: c.id, chLabel: '第' + c.num + '章', title: s.title, body: blocksText(s.blocks), hash: '#/' + c.id + '/' + s.id });
      });
      (c.terms || []).forEach(function (t) {
        INDEX.push({ type: '术语', ch: c.id, chLabel: '第' + c.num + '章', title: t.term + (t.en ? ' / ' + t.en : ''), body: plain(t.def), hash: '#/' + c.id + '/terms' });
      });
    });
  }
  function search(q) {
    if (!INDEX) buildIndex();
    var terms = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!terms.length) return [];
    var res = [];
    INDEX.forEach(function (d) {
      var title = d.title.toLowerCase(), body = d.body.toLowerCase();
      var score = 0, ok = true;
      terms.forEach(function (t) {
        var inT = title.indexOf(t), inB = body.indexOf(t);
        if (inT < 0 && inB < 0) { ok = false; return; }
        if (inT >= 0) score += 12 - Math.min(inT, 8);
        if (inB >= 0) score += 4;
      });
      if (!ok) return;
      res.push({ d: d, score: score });
    });
    res.sort(function (a, b) { return b.score - a.score; });
    // 每章最多 4 条
    var per = {}, out = [];
    res.forEach(function (r) {
      per[r.d.ch] = (per[r.d.ch] || 0) + 1;
      if (per[r.d.ch] <= 4) out.push(r.d);
    });
    return out.slice(0, 24);
  }
  function snippet(text, q) {
    var l = text.toLowerCase(), i = l.indexOf(q.toLowerCase());
    if (i < 0) return esc(text.slice(0, 92)) + (text.length > 92 ? '…' : '');
    var st = Math.max(0, i - 26), en = Math.min(text.length, i + q.length + 56);
    var s = (st > 0 ? '…' : '') + text.slice(st, en) + (en < text.length ? '…' : '');
    return esc(s).replace(new RegExp('(' + q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ')', 'ig'), '<mark>$1</mark>');
  }

  var searchSel = -1, searchList = [];
  function doSearch() {
    var q = $('#searchInput').value.trim();
    var box = $('#searchResults');
    if (!q) { box.innerHTML = '<div class="sr-empty">输入关键词，例如「补码」「流水线冒险」「dup2」「信号量」</div>'; searchList = []; return; }
    var list = search(q);
    searchList = list; searchSel = list.length ? 0 : -1;
    if (!list.length) { box.innerHTML = '<div class="sr-empty">没有找到「' + esc(q) + '」，换个更短的关键词试试。</div>'; return; }
    box.innerHTML = list.map(function (d, i) {
      return '<button class="sr-item' + (i === 0 ? ' sel' : '') + '" data-i="' + i + '">'
        + '<div class="sr-top"><span class="sr-type t-' + d.type + '">' + d.type + '</span>'
        + '<span class="sr-title">' + esc(d.title) + '</span><span class="sr-ch">' + d.chLabel + '</span></div>'
        + '<div class="sr-snip">' + snippet(d.body, q) + '</div></button>';
    }).join('');
    $$('.sr-item', box).forEach(function (b) {
      b.addEventListener('click', function () { gotoResult(parseInt(b.getAttribute('data-i'), 10)); });
    });
  }
  function gotoResult(i) {
    var d = searchList[i];
    if (!d) return;
    closeSearch();
    location.hash = d.hash;
  }
  function openSearch() {
    $('#overlay').hidden = false;
    setTimeout(function () { $('#searchInput').focus(); }, 30);
    doSearch();
  }
  function closeSearch() {
    $('#overlay').hidden = true;
    $('#searchInput').value = '';
    searchSel = -1;
  }

  /* ---------------- 侧边栏 / 事件 ---------------- */
  function closeSidebar() { $('#sidebar').classList.remove('open'); }

  function init() {
    renderTOC('home');
    renderProgress();
    render();

    window.addEventListener('hashchange', render);
    document.querySelector('.app').addEventListener('scroll', spy, { passive: true });

    $('#searchTrigger').addEventListener('click', openSearch);
    $('#overlay').addEventListener('click', function (e) { if (e.target === $('#overlay')) closeSearch(); });
    $('#searchInput').addEventListener('input', doSearch);
    $('#searchInput').addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!searchList.length) return;
        searchSel = (searchSel + (e.key === 'ArrowDown' ? 1 : searchList.length - 1)) % searchList.length;
        $$('.sr-item').forEach(function (b, i) { b.classList.toggle('sel', i === searchSel); });
        var s = $('.sr-item.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
      } else if (e.key === 'Enter' && searchSel >= 0) {
        gotoResult(searchSel);
      }
    });

    $('#menuBtn').addEventListener('click', function () { $('#sidebar').classList.toggle('open'); });

    $('#doneBtn').addEventListener('click', function () {
      var r = parseHash(); var ch = chById(r.id); if (!ch) return;
      if (state.done[ch.id]) delete state.done[ch.id]; else state.done[ch.id] = true;
      save(); renderProgress(); renderTOC(ch.id); updateDoneBtn(ch);
    });

    $('#resetBtn').addEventListener('click', function () {
      if (!confirm('确定清空全部学习记录与测验成绩？')) return;
      state = { done: {}, quiz: {}, last: null, seen: {} };
      save(); renderProgress(); render(); renderTOC(parseHash().id);
    });

    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      var typing = tag === 'input' || tag === 'textarea' || tag === 'select';
      if (e.key === 'Escape') { closeSearch(); closeSidebar(); return; }
      if (typing) return;
      if (e.key === '/') { e.preventDefault(); openSearch(); return; }
      if (!$('#overlay').hidden) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        var r = parseHash(); var ch = chById(r.id); if (!ch) return;
        var i = CH.indexOf(ch) + (e.key === 'ArrowRight' ? 1 : -1);
        if (CH[i]) location.hash = '#/' + CH[i].id;
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
