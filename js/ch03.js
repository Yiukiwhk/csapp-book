window.CHAPTERS = window.CHAPTERS || [];
window.CHAPTERS.push({
  id: 'ch03', num: 3,
  title: '处理器体系结构',
  subtitle: '从单周期数据通路到五级流水线',
  minutes: 55,
  tags: ['Y86-64', 'SEQ', '流水线', '冒险', '转发', 'CPI'],
  lead: '上一章的指令，在硬件里是一条流水线在跑。本章用教学用的 Y86-64 指令集，把「取指—译码—执行—访存—写回」拆开看：先看单周期实现如何工作，再看流水线为什么能把吞吐量提高五倍，最后看冒险如何让这条流水线停顿。',
  objectives: [
    '说出 SEQ 六个阶段各自读取什么、产生什么',
    '解释流水线为什么提高吞吐量而不降低单条指令延迟',
    '区分数据冒险、控制冒险，说明转发与停顿的适用条件',
    '计算给定指令序列在有无转发时的 CPI'
  ],
  demo: [
    {
      title: '五级流水线时序：打开/关闭转发',
      mount: function (el) {
        var prog = [
          { t: 'irmovq $10, %rax', rd: [], wr: ['rax'], load: false },
          { t: 'addq   %rax, %rbx', rd: ['rax', 'rbx'], wr: ['rbx'], load: false },
          { t: 'mrmovq 0(%rbx), %rcx', rd: ['rbx'], wr: ['rcx'], load: true },
          { t: 'addq   %rcx, %rdx', rd: ['rcx', 'rdx'], wr: ['rdx'], load: false },
          { t: 'irmovq $1, %rsi', rd: [], wr: ['rsi'], load: false },
          { t: 'addq   %rsi, %rdi', rd: ['rsi', 'rdi'], wr: ['rdi'], load: false }
        ];
        el.innerHTML = '<p class="demo-desc">同一段代码，转发（forwarding）开与关，停顿数完全不同。注意第 3、4 条之间的 <b>load-use 冒险</b>——它连转发也救不了。</p>'
          + '<div class="row"><label class="field"><input type="checkbox" data-fw checked> 启用数据转发</label>'
          + '<button class="btn primary" data-act="run">重新模拟</button>'
          + '<span class="chip" data-cpi>CPI —</span><span class="chip" data-st>停顿 —</span></div>'
          + '<div style="overflow-x:auto;margin-top:12px" data-out></div>'
          + '<p class="demo-note" data-msg></p>';

        function simulate(fw) {
          var n = prog.length;
          var slots = { f: null, d: null, e: null, m: null, w: null };
          var rec = prog.map(function () { return {}; });   // rec[i] = {F:cycle, D:.., E:.., M:.., W:..}
          var done = [], next = 0, cycle = 0, stalls = 0, bubbles = [];

          function hazard(dIdx) {
            var need = prog[dIdx].rd;
            if (!need.length) return false;
            var order = ['e', 'm'];
            for (var k = 0; k < order.length; k++) {
              var idx = slots[order[k]];
              if (idx == null) continue;
              var p = prog[idx];
              var hit = p.wr.some(function (w) { return need.indexOf(w) > -1; });
              if (!hit) continue;
              if (fw) { if (order[k] === 'e' && p.load) return true; }
              else return true;
            }
            return false;
          }

          while (done.length < n && cycle < 40) {
            cycle++;
            // 写回完成
            if (slots.w !== null) { rec[slots.w].W = cycle; done.push(slots.w); slots.w = null; }
            if (slots.m !== null) { rec[slots.m].M = cycle; slots.w = slots.m; slots.m = null; }
            if (slots.e !== null) { rec[slots.e].E = cycle; slots.m = slots.e; slots.e = null; }

            var stalled = false;
            if (slots.d !== null) {
              if (hazard(slots.d)) { stalled = true; stalls++; bubbles.push(cycle); }
              else { rec[slots.d].D = cycle; slots.e = slots.d; slots.d = null; }
            }
            if (!stalled && slots.f !== null) { rec[slots.f].F = cycle; slots.d = slots.f; slots.f = null; }
            if (!stalled && next < n) { slots.f = next; next++; }
          }
          return { rec: rec, cycles: cycle, stalls: stalls, bubbleCycles: bubbles, maxW: cycle };
        }

        function draw(fw) {
          var r = simulate(fw);
          var maxC = 0;
          r.rec.forEach(function (x) { maxC = Math.max(maxC, x.W || 0); });
          var head = '<tr><th class="instr" style="background:none"></th>';
          for (var c = 1; c <= maxC; c++) head += '<th>' + c + '</th>';
          head += '</tr>';
          var rows = prog.map(function (p, i) {
            var h = '<tr><td class="instr">' + (i + 1) + '  ' + p.t + '</td>';
            for (var c = 1; c <= maxC; c++) {
              var st = null;
              ['F', 'D', 'E', 'M', 'W'].forEach(function (k) { if (r.rec[i][k] === c) st = k; });
              if (st) h += '<td class="stg-' + st + '">' + st + '</td>';
              else h += '<td class="empty"></td>';
            }
            return h + '</tr>';
          }).join('');
          el.querySelector('[data-out]').innerHTML = '<table class="pipe-table"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table>';
          var cpi = (r.cycles / prog.length).toFixed(2);
          el.querySelector('[data-cpi]').textContent = 'CPI ' + cpi;
          el.querySelector('[data-st]').textContent = '总周期 ' + r.cycles;
          el.querySelector('[data-msg]').textContent = fw
            ? '转发开启：ALU 的结果从 EX/MEM 或 MEM/WB 流水寄存器直接送回 EX 的入口，所以 ALU→ALU 的依赖不需要停顿。但 mrmovq 的数据要到访存阶段结束才有，紧跟其后的 addq 必须停 1 个周期（共 ' + r.stalls + ' 个停顿周期）。'
            : '转发关闭：任何「写后读」都必须等生产者写回寄存器堆，消费者才能译码。第 2 条要等第 1 条写回，第 3 条要等第 2 条……整条流水线几乎退化成串行（共 ' + r.stalls + ' 个停顿周期）。';
        }

        el.addEventListener('click', function (e) {
          if (e.target.closest('[data-act]') || e.target.matches('[data-fw]')) {
            draw(el.querySelector('[data-fw]').checked);
          }
        });
        draw(true);
      }
    }
  ],
  sections: [
    {
      id: 'isa', title: '指令集：软硬件的契约',
      blocks: [
        { t: 'p', html: '**指令集体系结构**（ISA）是软件与硬件之间唯一正式的契约。它规定了有哪些指令、哪些寄存器、指令如何编码、执行后对可见状态（寄存器、内存、条件码、PC）产生什么影响。至于内部怎么实现——单周期、流水线、乱序、超标量——软件不需要知道。' },
        { t: 'p', html: '为了教学，教材定义了一套精简的 **Y86-64**：15 个寄存器（`%rax` 到 `%r14`，没有 `%r15`），指令只有 `halt`、`nop`、`rrmovq`、`irmovq`、`rmmovq`、`mrmovq`、四种整数运算、四种跳转、`call`/`ret`、`pushq`/`popq`。它砍掉了浮点、地址模式、特权指令，但保留了 x86-64 的全部结构性问题。' },
        { t: 'table', head: ['类别', '指令', '说明'], rows: [
          ['传送', 'rrmovq / irmovq', '寄存器→寄存器；立即数→寄存器'],
          ['访存', 'rmmovq / mrmovq', '寄存器→内存；内存→寄存器'],
          ['运算', 'addq / subq / andq / xorq', '设置 ZF、SF、OF'],
          ['跳转', 'jmp / jle / jl / je / jne / jge / jg', '根据条件码跳转'],
          ['栈', 'pushq / popq', '压栈 / 弹栈，修改 %rsp'],
          ['过程', 'call / ret', '压入/弹出返回地址'],
          ['其他', 'halt / nop', '停机 / 空操作']
        ] },
        { t: 'note', kind: 'key', title: '只暴露状态，不暴露实现', html: 'ISA 只承诺「程序执行完，寄存器和内存是什么样」。正因为如此，同一份二进制可以在不同微架构上跑：Intel 与 AMD 的实现完全不同，但都能执行你的程序。' }
      ]
    },
    {
      id: 'seq', title: 'SEQ：一条指令的六个阶段',
      blocks: [
        { t: 'p', html: '单周期实现（SEQ）把每条指令拆成六个阶段，每个阶段组合一段逻辑，用寄存器隔开：' },
        { t: 'fig', svg: '<svg viewBox="0 0 680 176" width="680" role="img" aria-label="SEQ 六阶段">'
          + '<defs><marker id="a3" markerWidth="8" markerHeight="8" refX="7" refY="4" orient="auto"><path d="M0 0 L8 4 L0 8 z" fill="#9fb0c0"/></marker></defs>'
          + [[10, '取指', 'Fetch', '读 PC 处的指令字节，算出 valP'], [122, '译码', 'Decode', '读寄存器堆，得到 valA/valB'], [234, '执行', 'Execute', 'ALU 运算，算条件与目标地址'], [346, '访存', 'Memory', '读或写数据内存'], [458, '写回', 'Write back', '把结果写回寄存器堆'], [570, '更新 PC', 'PC update', 'PC ← 下一条地址']].map(function (b, i) {
            return '<g><rect x="' + b[0] + '" y="34" width="96" height="66" rx="7" fill="' + (i === 5 ? '#f0edf8' : '#eaf1f8') + '" stroke="' + (i === 5 ? '#d8d0ea' : '#c2d6e8') + '"/>'
              + '<text x="' + (b[0] + 48) + '" y="56" font-size="12" fill="#1b1e23" text-anchor="middle">' + b[1] + '</text>'
              + '<text x="' + (b[0] + 48) + '" y="72" font-size="9.5" fill="#79818c" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">' + b[2] + '</text>'
              + '<text x="' + (b[0] + 48) + '" y="120" font-size="9" fill="#79818c" text-anchor="middle">' + b[3] + '</text>'
              + (i < 5 ? '<line x1="' + (b[0] + 96) + '" y1="67" x2="' + (b[0] + 110) + '" y2="67" stroke="#9fb0c0" stroke-width="1.4" marker-end="url(#a3)"/>' : '')
              + '</g>';
          }).join('')
          + '<text x="10" y="24" font-size="11" fill="#4b5560">一条指令在同一时钟周期内走完全部六个阶段（组合逻辑串联）</text>'
          + '<text x="10" y="152" font-size="11" fill="#79818c">时钟周期必须迁就最慢的那一段（通常是访存），所以单周期实现的 CPI = 1，但主频很低</text>'
          + '</svg>' },
        { t: 'p', html: '六个阶段里，**执行**最复杂：它要根据指令类型选择 ALU 的运算（加法、减法、与、异或、地址偏移），还要计算条件码 `ZF/SF/OF` 与跳转目标。**访存**阶段只有 `rmmovq`/`mrmovq`/`pushq`/`popq`/`call`/`ret` 才真正访问内存。' },
        { t: 'p', html: 'SEQ 的问题是：每个周期只用得起最慢阶段的时间，其余硬件在空转。一条 `addq` 根本不需要访存，却也要等满一整个访存周期。**流水线**就是让这些空闲的硬件去处理别的指令。' },
        { t: 'note', kind: 'tip', title: '一个容易混淆的点', html: 'SEQ 的「更新 PC」在流水线版本里被合并进「取指」阶段——因为取下一条指令时必须知道它的地址。所以经典的流水线是**五级**，不是六级。' }
      ]
    },
    {
      id: 'pipeline', title: '流水线：吞吐量与延迟的分离',
      blocks: [
        { t: 'p', html: '流水线的核心思想是**在阶段之间插入寄存器**，让不同指令占据不同阶段。这样每个周期都有一条指令完成，也有一条新指令进入。' },
        { t: 'table', head: ['指令', 'C1', 'C2', 'C3', 'C4', 'C5', 'C6', 'C7'], rows: [
          ['1  irmovq', 'F', 'D', 'E', 'M', 'W', '', ''],
          ['2  addq', '', 'F', 'D', 'E', 'M', 'W', ''],
          ['3  mrmovq', '', '', 'F', 'D', 'E', 'M', 'W'],
          ['4  addq', '', '', '', 'F', 'D', 'E', 'M'],
          ['5  irmovq', '', '', '', '', 'F', 'D', 'E']
        ], caption: '理想情况下，5 级流水线的吞吐量是 1 条/周期，而单条指令的延迟仍是 5 个周期。' },
        { t: 'p', html: '两个指标必须分清：**延迟**（latency）是一条指令从进入到完成的时间，流水线并没有缩短它，甚至因为寄存器开销略微变长；**吞吐量**（throughput）是单位时间完成的指令数，流水线把它提高了约 5 倍。CPU 的性能瓶颈通常在后者的意义上。' },
        { t: 'p', html: '代价是复杂度：一旦指令重叠，就必须处理「前一条还没写回、后一条就要读」的情况，以及「取指取错了地方」的情况。这些统称**冒险**（hazard）。' }
      ]
    },
    {
      id: 'hazards', title: '冒险、转发与停顿',
      blocks: [
        { t: 'p', html: '冒险分三类：' },
        { t: 'table', head: ['类型', '成因', '典型解法'], rows: [
          ['数据冒险', '后一条指令要读的寄存器还没被前一条写入', '转发（forwarding）、停顿（stall）'],
          ['控制冒险', '跳转还没决定，已经取了下一条指令', '分支预测、延迟槽、流水线冲刷'],
          ['结构冒险', '两条指令同时要用同一个硬件', '分离指令/数据存储器、增加端口']
        ] },
        { t: 'p', html: '**转发**是最优雅的解法：ALU 的结果在 E 阶段末尾就产生了，没必要等它写回寄存器堆再读。把 EX/MEM 与 MEM/WB 流水寄存器里的值直接引到 ALU 入口，绝大多数「写后读」依赖就能零代价解决。' },
        { t: 'p', html: '但有一类依赖转发也救不了：**load-use 冒险**。`mrmovq` 的数据要等访存阶段结束才拿到，而紧跟其后的指令在 E 阶段就需要它。这时只能**停顿**一个周期：保持取指和译码不动，向执行阶段插入一个气泡（bubble）。' },
        { t: 'demo', i: 0 },
        { t: 'p', html: '停顿时整条流水线并没有停——后面的指令只是被推迟进入。所以停顿一个周期，总周期数也只增加一个。真正糟糕的是**控制冒险**：如果跳转方向判断错了，已经取入的两条指令必须被冲刷掉，代价是 2 个周期。' },
        { t: 'note', kind: 'warn', title: '为什么分支预测很重要', html: '典型程序每 5~7 条指令就有一次分支。如果预测错误率 10%，每次错 15 个周期（现代深流水线），性能损失可达 30% 以上。这就是为什么编译器尽量避免不可预测的分支（用 cmov），CPU 花大量晶体管做预测器。' }
      ]
    },
    {
      id: 'exceptions', title: '异常与流水线的交互',
      blocks: [
        { t: 'p', html: '指令可能出错：除零、非法指令、访存越界、缺页。在单周期里，出错就跳转到异常处理程序。在流水线里，事情变复杂了——出错指令后面还有几条指令正在执行。' },
        { t: 'p', html: '处理原则是：**异常是精确的**（precise）。处理器必须保证，异常发生时，出错指令之前的所有指令都已完成，之后的所有指令都没有产生可见影响。实现方式是：记录异常状态，等出错指令到达写回阶段时，冲刷掉它后面的所有指令，再把控制权交给异常处理程序。' },
        { t: 'note', kind: 'link', title: '通向第 6、7 章', html: '**缺页**就是访存阶段产生的一种异常：MMU 发现页表项无效，CPU 陷入内核，内核把页面从磁盘调入、更新页表，然后重新执行那条指令。第 6 章讲异常控制流的分类，第 7 章讲缺页处理的完整流程——它们都是「流水线异常」这个机制的软件侧。' }
      ]
    }
  ],
  terms: [
    { term: 'ISA', en: 'Instruction Set Architecture', def: '指令与可见状态的规范，是编译器与处理器之间的契约。' },
    { term: '数据通路', en: 'datapath', def: '执行指令的硬件部件集合：ALU、寄存器堆、存储器、多路选择器与连线。' },
    { term: 'SEQ', en: 'sequential implementation', def: '每条指令在一个周期内走完六个阶段的单周期实现，CPI=1 但主频低。' },
    { term: '流水线', en: 'pipeline', def: '把指令执行拆成多级、让多条指令重叠执行，提高吞吐量。' },
    { term: '吞吐量 / 延迟', en: 'throughput / latency', def: '单位时间完成数 / 单条指令耗时。流水线提升前者，不改善后者。' },
    { term: '数据冒险', en: 'data hazard', def: '后一条指令依赖前一条尚未写回的结果。' },
    { term: '转发', en: 'forwarding / bypassing', def: '把流水寄存器中的中间结果直接送给执行阶段，避免等待写回。' },
    { term: '停顿', en: 'stall', def: '暂停取指与译码，向执行阶段插入气泡，等待依赖满足。' },
    { term: 'load-use 冒险', en: 'load-use hazard', def: 'load 的数据在访存后才可用，紧跟其后的使用必须停顿一周期，转发无法消除。' },
    { term: '控制冒险', en: 'control hazard', def: '分支结果未定时已取指，需预测或冲刷。' },
    { term: 'CPI', en: 'cycles per instruction', def: '平均每条指令消耗的时钟周期数，理想流水线为 1。' },
    { term: '精确异常', en: 'precise exception', def: '异常指令之前的指令全部完成、之后的全部未生效的状态。' }
  ],
  takeaway: [
    'ISA 定义「发生什么」，微架构决定「怎么发生」。',
    '单周期实现简单但浪费硬件；流水线用重叠执行把吞吐量提高数倍。',
    '转发解决大部分数据冒险，load-use 必须停顿一周期。',
    '控制冒险靠预测，预测失败就要冲刷，代价随流水深度增加。',
    '现代 CPU 在五级流水之上还有乱序、超标量、多核，但基本矛盾没变。'
  ],
  quiz: [
    {
      q: '五级流水线中，一条指令的延迟和吞吐量分别是？',
      opts: ['1 周期 / 5 条每周期', '5 周期 / 1 条每周期', '5 周期 / 5 条每周期', '1 周期 / 1 条每周期'],
      a: 1,
      exp: '每条指令仍要走完 5 个阶段（延迟 5 周期），但由于重叠执行，稳定状态下每周期完成一条（吞吐量 1 条/周期）。'
    },
    {
      q: '哪种冒险无法仅靠转发消除？',
      opts: ['ALU 结果被下一条指令立即使用', 'load 的结果被下一条指令立即使用', '两条指令写同一个寄存器', '两条指令都访存'],
      a: 1,
      exp: 'load 的数据要到 M 阶段结束才拿到，而紧跟的指令在 E 阶段就要用，中间没有可转发的时间窗口，必须停顿一周期。'
    },
    {
      q: '为什么要保证异常是「精确」的？',
      opts: ['为了让异常处理程序跑得更快', '为了让出错指令之前的指令完成、之后的指令不产生可见影响，便于恢复与重启', '为了减少流水线级数', '为了避免数据冒险'],
      a: 1,
      exp: '精确异常保证程序状态等价于「顺序执行到出错指令为止」。缺页处理正是依赖这一点：修好页表后重新执行该指令即可。'
    },
    {
      q: '一台 5 级流水线 CPU 顺序执行 100 条指令，其中 20 次 load-use 停顿、5 次分支预测失败（每次冲刷 2 周期），总周期数最接近？',
      opts: ['100', '120', '135', '150'],
      a: 2,
      exp: '基础周期 100 条 + 流水线填充 4 周期 = 104；加 20 个停顿周期与 5×2=10 个冲刷周期，共约 134，最接近 135。CPI ≈ 1.34。'
    },
    {
      q: '把 `%rsp` 的更新放在取指阶段而不是独立阶段，主要原因是？',
      opts: ['节省寄存器', '取下一条指令需要知道它的地址，必须在取指时算出 PC', '为了让 halt 更简单', '为了支持中断'],
      a: 1,
      exp: 'PC 的选择（valP、跳转目标、ret 地址）是取指的一部分，PC 更新与取指在同一阶段完成，所以经典流水线是五级而非六级。'
    }
  ]
});
