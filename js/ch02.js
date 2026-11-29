window.CHAPTERS = window.CHAPTERS || [];
window.CHAPTERS.push({
  id: 'ch02', num: 2,
  title: '机器级代码',
  subtitle: '寄存器、指令、控制流与过程调用',
  minutes: 65,
  tags: ['x86-64', '汇编', '寄存器', '栈帧', '条件码', '缓冲区溢出'],
  lead: '编译器把 C 变成一串字节，CPU 只认识这串字节。本章站在中间位置：用 x86-64 汇编读懂「程序到底做了什么」。你会发现 C 的控制结构、函数调用、数组访问，全都能还原成几十条指令；理解这层映射，调试和性能分析才有地基。',
  objectives: [
    '读懂 AT&T 语法的操作数形式与寻址模式 `D(Rb,Ri,S)`',
    '解释条件码 CF/ZF/SF/OF 如何支撑 if、循环与比较',
    '画出 call/ret 期间的栈帧变化，说明哪些寄存器由谁保存',
    '识别数组、结构体的地址计算，并解释缓冲区溢出的原理与防护'
  ],
  demo: [
    {
      title: '单步执行一段汇编',
      mount: function (el) {
        var prog = [
          { t: 'movq  $0, %rax', c: 'sum = 0', op: 'mov', a: [0, 'rax'] },
          { t: 'movq  $1, %rcx', c: 'i = 1', op: 'mov', a: [1, 'rcx'] },
          { label: '.loop:', c: '循环入口地址' },
          { t: 'cmpq  $5, %rcx', c: '比较 i 与 5（计算 rcx−5）', op: 'cmp', a: [5, 'rcx'] },
          { t: 'jg    .done', c: 'i > 5 则跳出循环', op: 'jg', target: '.done' },
          { t: 'addq  %rcx, %rax', c: 'sum += i', op: 'addr', a: ['rcx', 'rax'] },
          { t: 'addq  $1, %rcx', c: 'i++', op: 'addi', a: [1, 'rcx'] },
          { t: 'jmp   .loop', c: '回到循环入口', op: 'jmp', target: '.loop' },
          { label: '.done:', c: '循环出口地址' },
          { t: 'ret', c: '返回，%rax 即返回值', op: 'ret' }
        ];
        function labelIndex(name) {
          for (var i = 0; i < prog.length; i++) if (prog[i].label === name) return i;
          return -1;
        }

        el.innerHTML = '<p class="demo-desc">这段汇编等价于 <code class="inl">long f(void){ long sum=0; for(long i=1;i&lt;=5;i++) sum+=i; return sum; }</code>。单步执行，注意两件事：<b>标签（<code class="inl">.loop:</code> / <code class="inl">.done:</code>）只是地址标记，本身不产生指令</b>；<code class="inl">cmpq</code> 之后标志位如何决定跳转。</p>'
          + '<div style="display:flex;gap:16px;flex-wrap:wrap">'
          + '<div style="flex:1 1 300px;min-width:270px"><div class="codeblock" style="margin:0"><pre style="padding:9px 11px" data-code></pre></div></div>'
          + '<div style="flex:1 1 230px;min-width:210px">'
          + '<div class="stat-grid" style="grid-template-columns:repeat(2,1fr);margin:0">'
          + '<div class="stat"><div class="st-l">%rax (sum)</div><div class="st-v" data-r="rax">0</div></div>'
          + '<div class="stat"><div class="st-l">%rcx (i)</div><div class="st-v" data-r="rcx">0</div></div>'
          + '<div class="stat"><div class="st-l">%rdx</div><div class="st-v" data-r="rdx">0</div></div>'
          + '<div class="stat"><div class="st-l">%rsi</div><div class="st-v" data-r="rsi">0</div></div>'
          + '</div>'
          + '<div class="row" style="margin-top:10px"><span class="chip" data-f="ZF">ZF 0</span>'
          + '<span class="chip" data-f="SF">SF 0</span><span class="chip" data-f="OF">OF 0</span></div>'
          + '<p class="demo-note" data-msg style="min-height:56px"></p></div></div>'
          + '<div class="row" style="margin-top:11px"><button class="btn primary" data-act="step">单步 ▸</button>'
          + '<button class="btn" data-act="run">运行到结束</button>'
          + '<button class="btn" data-act="reset">重置</button></div>';

        var r = { rax: 0, rcx: 0, rdx: 0, rsi: 0 }, f = { ZF: 0, SF: 0, OF: 0 }, pc = 0, done = false;
        var codeEl = el.querySelector('[data-code]');

        function renderCode() {
          codeEl.innerHTML = prog.map(function (p, i) {
            var here = i === pc;
            var marker = here ? '▶ ' : '  ';
            var cls = here ? ' style="background:#eaf1f8;display:block"' : ' style="display:block"';
            var body = p.label
              ? '<span style="color:#94620f;font-weight:600">' + p.label + '</span>'
              : p.t;
            return '<span' + cls + '>' + marker + (i + 1).toString().padStart(2) + '  ' + body + '</span>';
          }).join('');
        }
        function renderState() {
          ['rax', 'rcx', 'rdx', 'rsi'].forEach(function (k) {
            el.querySelector('[data-r="' + k + '"]').textContent = r[k];
          });
          ['ZF', 'SF', 'OF'].forEach(function (k) {
            var c = el.querySelector('[data-f="' + k + '"]');
            c.textContent = k + ' ' + f[k];
            c.classList.toggle('on', !!f[k]);
          });
        }
        function flags(a, b, res) {
          f.ZF = res === 0 ? 1 : 0;
          f.SF = res < 0 ? 1 : 0;
          var sa = a < 0, sb = b < 0, sr = res < 0;
          f.OF = (sa !== sb && sr !== sa) ? 1 : 0;
        }
        function msg(s) { el.querySelector('[data-msg]').textContent = s; }

        function step() {
          if (done) return;
          var p = prog[pc];
          if (p.label) {
            msg('执行到标签 ' + p.label + '：标签只是给这个地址起了个名字，本身不产生任何指令，也不消耗时间。');
            pc++;
          }
          else if (p.op === 'mov') { r[p.a[1]] = p.a[0]; msg('把立即数 ' + p.a[0] + ' 写入 %' + p.a[1] + '。movq 只搬数据，不影响标志位。'); pc++; }
          else if (p.op === 'cmp') {
            var res = r[p.a[1]] - p.a[0];
            flags(r[p.a[1]], p.a[0], res);
            msg('cmpq $5, %rcx 实际做减法 ' + r[p.a[1]] + ' − ' + p.a[0] + ' = ' + res + '（结果丢弃，只留标志位）：ZF=' + f.ZF + '，SF=' + f.SF + '，OF=' + f.OF + '。');
            pc++;
          }
          else if (p.op === 'jg') {
            var taken = f.ZF === 0 && f.SF === f.OF;
            var tj = labelIndex(p.target);
            msg('jg 的条件是 ZF=0 且 SF=OF → ' + (taken ? '成立，跳到标签 ' + p.target + '（第 ' + (tj + 1) + ' 行）。' : '不成立，顺序执行下一条。'));
            pc = taken ? tj : pc + 1;
          }
          else if (p.op === 'jmp') {
            var jt = labelIndex(p.target);
            msg('无条件跳到标签 ' + p.target + '（第 ' + (jt + 1) + ' 行），开始下一轮循环。');
            pc = jt;
          }
          else if (p.op === 'addr') { var o = r[p.a[1]]; r[p.a[1]] = o + r[p.a[0]]; flags(o, r[p.a[0]], r[p.a[1]]); msg('addq %rcx, %rax：%rax ← ' + o + ' + ' + r[p.a[0]] + ' = ' + r[p.a[1]] + '。'); pc++; }
          else if (p.op === 'addi') { var o2 = r[p.a[1]]; r[p.a[1]] = o2 + p.a[0]; flags(o2, p.a[0], r[p.a[1]]); msg('addq $1, %rcx：i 自增到 ' + r[p.a[1]] + '。'); pc++; }
          else { done = true; msg('ret 返回，%rax = ' + r.rax + '，正好是 1+2+3+4+5。'); }
          if (pc >= prog.length) { done = true; }
          renderCode(); renderState();
        }
        function reset() {
          r = { rax: 0, rcx: 0, rdx: 0, rsi: 0 }; f = { ZF: 0, SF: 0, OF: 0 }; pc = 0; done = false;
          renderCode(); renderState(); msg('准备就绪。点「单步」逐条执行。');
        }
        el.addEventListener('click', function (e) {
          var b = e.target.closest('[data-act]'); if (!b) return;
          var a = b.getAttribute('data-act');
          if (a === 'step') step();
          if (a === 'reset') reset();
          if (a === 'run') { var n = 0; while (!done && n++ < 60) step(); }
        });
        reset();
      }
    },
    {
      title: '常考指令速查',
      mount: function (el) {
        var OPS = [
          /* ---- 数据传送 ---- */
          { i: 'movb / movw / movl / movq  S, D', en: 'MOVE · b=byte(1B) w=word(2B) l=long(4B) q=quadword(8B)', k: '传送', h: 3, d: '把 1 / 2 / 4 / 8 字节从 S 搬到 D。源和目的不能同时是内存。写 32 位子寄存器（如 movl）会<b>自动清零高 32 位</b>。' },
          { i: 'movzbq / movzbl  S, D', en: 'MOVE with Zero extension · z=zero 高位补 0', k: '传送', h: 2, d: '零扩展传送：小值搬进大寄存器，高位补 0。对应 C 里 unsigned char → long 这类转换。' },
          { i: 'movsbq / movsbl / movswq  S, D', en: 'MOVE with Sign extension · s=sign 高位补符号位', k: '传送', h: 2, d: '符号扩展传送：高位补符号位。对应 C 里 int → long 的隐式提升。' },
          { i: 'cltq', en: 'Convert Long To Quad —— 32 位 long 扩到 64 位 quad', k: '传送', h: 2, d: '把 %eax 符号扩展到 %rax，等价于 movslq %eax, %rax。常出现在求值 32 位结果之后。' },
          { i: 'leaq  S, D', en: 'Load Effective Address —— 加载「有效地址」，只算不读', k: '传送', h: 3, d: '只算地址、<b>不访问内存</b>。编译器拿它做加法乘法：leaq 8(%rdi,%rdi,4), %rax 就是 rdi*5 + 8。看到 lea 出现在算术里不要慌。' },
          { i: 'pushq  S', en: 'PUSH —— 压栈（%rsp 先减 8 再写入）', k: '传送', h: 2, d: '%rsp 先减 8，再把 S 写到新的栈顶。' },
          { i: 'popq  D', en: 'POP —— 出栈（先读出再加 8）', k: '传送', h: 2, d: '从栈顶读出 8 字节放进 D，然后 %rsp 加 8。' },
          { i: 'cqto', en: 'Convert Quad to Octoword —— 8 字节扩成 16 字节（octo=8 个 word）', k: '传送', h: 2, d: '把 %rax 的符号扩展到 %rdx:%rax。<b>有符号除法 idivq 之前必须做</b>，否则 %rdx 是脏值，结果错误甚至触发除法异常。' },
          { i: 'xchg  S, D', en: 'eXCHanGe —— 交换两个操作数', k: '传送', h: 1, d: '交换两个操作数。多核下要加 lock 前缀才是原子的。' },

          /* ---- 算术 ---- */
          { i: 'addq  S, D', en: 'ADD —— 加（addition）', k: '算术', h: 3, d: 'D = D + S，同时设置 CF / ZF / SF / OF。' },
          { i: 'subq  S, D', en: 'SUBtract —— 减', k: '算术', h: 3, d: 'D = D − S。注意 AT&T 顺序是「源, 目的」。' },
          { i: 'imulq  S, D', en: 'Integer MULtiply —— i=integer，有符号乘', k: '算术', h: 3, d: '有符号乘：D = D × S，只保留低 64 位。两操作数形式是编译器最常用的。' },
          { i: 'imulq  S', en: 'Integer MULtiply，单操作数 → 128 位积', k: '算术', h: 2, d: '单操作数形式：%rdx:%rax = %rax × S，得到完整 128 位积。和上面的双操作数形式不是一回事。' },
          { i: 'mulq  S', en: 'MULtiply —— 没有 i，就是无符号版', k: '算术', h: 1, d: '无符号版的 128 位乘法，结果同样在 %rdx:%rax。' },
          { i: 'idivq  S', en: 'Integer DIVide —— i=integer，有符号除', k: '算术', h: 3, d: '有符号除法：%rdx:%rax ÷ S，<b>商放 %rax、余数放 %rdx</b>。除数为 0 或商溢出都会触发 #DE 异常（SIGFPE）。' },
          { i: 'divq  S', en: 'DIVide —— 无符号版（无 i）', k: '算术', h: 2, d: '无符号除法。执行前要 xor %edx, %edx 把高 32 位清零。' },
          { i: 'incq / decq  D', en: 'INCrement / DECrement —— 自增 / 自减', k: '算术', h: 1, d: '加一 / 减一。<b>会修改标志位</b>（这一点和 lea 不同，别把它们混着用）。' },
          { i: 'negq  D', en: 'NEGate —— 取负', k: '算术', h: 1, d: '取相反数（补码意义上的 0 − D）。' },

          /* ---- 逻辑与移位 ---- */
          { i: 'andq  S, D', en: 'AND —— 按位与', k: '逻辑移位', h: 2, d: '按位与，常用来做掩码、取低位。' },
          { i: 'orq  S, D', en: 'OR —— 按位或', k: '逻辑移位', h: 2, d: '按位或，常用来合并位域。' },
          { i: 'xorq  S, D', en: 'eXclusive OR —— 异或（X 读作 exclusive）', k: '逻辑移位', h: 3, d: '按位异或。<b>xor %eax, %eax 是清零惯用法</b>：比 mov $0 短，代价是顺带把标志位清掉。' },
          { i: 'notq  D', en: 'NOT —— 按位取反', k: '逻辑移位', h: 1, d: '按位取反，<b>不影响标志位</b>（这点和 neg 不同）。' },
          { i: 'salq / shlq  k, D', en: 'Shift Arithmetic Left / SHift Left —— 两者等价', k: '逻辑移位', h: 2, d: '左移 k 位，低位补 0。两种写法等价。' },
          { i: 'sarq  k, D', en: 'Shift Arithmetic Right —— a=arithmetic 算术右移', k: '逻辑移位', h: 3, d: '<b>算术右移</b>：高位补符号位。有符号数除以 2 的幂用它。' },
          { i: 'shrq  k, D', en: 'SHift Right —— 逻辑右移，高位补 0', k: '逻辑移位', h: 3, d: '<b>逻辑右移</b>：高位补 0。无符号数用它。有符号数误用 shr 会得到错误的正数。' },
          { i: 'salq  %cl, D', en: 'Shift Arithmetic Left，位数放在 %cl（count low）', k: '逻辑移位', h: 2, d: '移位量大于 1 且不是常量时，<b>只能放在 %cl</b> 里。移位量按 64 取模。' },

          /* ---- 比较与测试 ---- */
          { i: 'cmpq  S2, S1', en: 'CoMPare —— 比较（做减法，只留标志）', k: '比较测试', h: 3, d: '计算 S1 − S2 并设置标志位，<b>结果丢弃</b>。切记 AT&T 里是「S1 减 S2」，写成 cmpq $5, %rcx 就是 rcx − 5。' },
          { i: 'testq  S2, S1', en: 'TEST —— 试探位（做与，只留标志）', k: '比较测试', h: 3, d: '计算 S1 & S2 并设标志，结果同样丢弃。test %rax, %rax 是判零、判负的标准写法。' },
          { i: 'sete / setne  D', en: 'SET byte if Equal / Not Equal —— e=equal', k: '比较测试', h: 2, d: '按 ZF 写 1 字节 0 或 1。后面通常接 movzbl 才能得到 32 位 int 结果。' },
          { i: 'setl / setle / setg / setge  D', en: 'SET if Less / L-or-Equal / Greater / G-or-Equal —— 有符号', k: '比较测试', h: 2, d: '有符号比较的结果 → 一个字节。' },
          { i: 'seta / setae / setb / setbe  D', en: 'SET if Above / Above-or-Equal / Below / B-or-Equal —— 无符号', k: '比较测试', h: 2, d: '无符号比较的结果 → 一个字节。和上一组不要混用。' },

          /* ---- 跳转 ---- */
          { i: 'jmp / jmpq  L', en: 'JuMP / JuMP Quadword —— q 指跳转地址宽 8 字节', k: '跳转', h: 3, d: '无条件跳转。循环末尾那条「回到循环入口」就是它。objdump 里带 <code>*</code> 的间接跳转几乎总显示成 <code>jmpq</code>。' },
          { i: 'je / jz, jne / jnz  L', en: 'Jump if Equal / Jump if Zero —— e 与 z 是同一个条件', k: '跳转', h: 3, d: 'ZF = 1 / ZF = 0 时跳转。两组是同一条指令的两个名字。' },
          { i: 'js / jns  L', en: 'Jump if Sign / Not Sign —— 看符号位', k: '跳转', h: 1, d: '看 SF：结果为负 / 非负。' },
          { i: 'jg / jge  L', en: 'Jump if Greater / Greater-or-Equal —— 有符号的大于', k: '跳转', h: 3, d: '<b>有符号</b> 大于 / 大于等于。jg 的条件是 ZF=0 且 SF=OF；jge 是 SF=OF。' },
          { i: 'jl / jle  L', en: 'Jump if Less / Less-or-Equal —— 有符号的小于', k: '跳转', h: 3, d: '<b>有符号</b> 小于 / 小于等于。jl 的条件是 SF≠OF；jle 是 ZF=1 或 SF≠OF。' },
          { i: 'ja / jae  L', en: 'Jump if Above / Above-or-Equal —— 无符号的「高于」', k: '跳转', h: 3, d: '<b>无符号</b> 大于 / 大于等于。ja 的条件是 CF=0 且 ZF=0。' },
          { i: 'jb / jbe  L', en: 'Jump if Below / Below-or-Equal —— 无符号的「低于」', k: '跳转', h: 3, d: '<b>无符号</b> 小于 / 小于等于。jb 就是 CF=1。' },
          { i: 'jmpq  *T(,%rdi,8)', en: 'indirect JuMP Quadword —— 从跳转表取出 8 字节地址再跳', k: '跳转', h: 2, d: '跳转表间接跳转（也写作 <code>jmp *T(,%rdi,8)</code>）。看到它就说明源码里有一个 case 值密集的 switch。' },

          /* ---- 条件传送 ---- */
          { i: 'cmove / cmovne  S, D', en: 'Conditional MOVE —— 条件成立才搬，不跳转', k: '条件传送', h: 2, d: '条件成立才把 S 搬进 D，<b>不改变控制流</b>，因此没有分支预测失败的代价。' },
          { i: 'cmovl / cmovg / cmova  S, D', en: 'Conditional MOVE if Less / Greater / Above —— 后缀复用条件码缩写', k: '条件传送', h: 2, d: '带符号 / 无符号条件的传送。注意：它不能用于「可能解引用空指针」的表达式，因为两边都会求值。' },

          /* ---- 栈与调用 ---- */
          { i: 'call / callq  L', en: 'CALL / CALL Quadword —— 压返回地址后跳转', k: '栈与调用', h: 3, d: '把返回地址压栈（%rsp −= 8），然后跳到 L。objdump 通常写成 <code>callq</code>；<code>gcc -S</code> 生成的 .s 里写 <code>call</code>。' },
          { i: 'ret / retq', en: 'RETurn / RETurn Quadword', k: '栈与调用', h: 3, d: '从栈顶弹出返回地址，跳回去。栈被破坏时 ret 就会跳到攻击者指定处。objdump 显示为 <code>retq</code>。' },
          { i: 'leave / leaveq', en: 'LEAVE / LEAVE Quadword —— 离开栈帧', k: '栈与调用', h: 1, d: '等价于 mov %rbp, %rsp; pop %rbp，函数返回前撤销栈帧。' },

          /* ---- 其他 ---- */
          { i: 'nop', en: 'No OPeration —— 空操作', k: '其他', h: 1, d: '空操作，用于指令对齐或占位。<b>它不代表「函数结束」</b>，收尾要用 ret。' },
          { i: 'syscall', en: 'SYStem CALL —— 系统调用', k: '其他', h: 2, d: '陷入内核执行系统调用，参数在 %rdi %rsi %rdx %r10 %r8 %r9，编号在 %rax（第 8 章）。' },
          { i: 'rep movsb / rep stosb', en: 'REPeat MOVe String Byte / STOre String Byte —— 重复搬运/填充字节', k: '其他', h: 1, d: '配合 %rsi / %rdi / %rcx 做块复制与块填充，是 memcpy / memset 的底层实现。' }
        ];
        var CATS = ['全部', '传送', '算术', '逻辑移位', '比较测试', '跳转', '条件传送', '栈与调用', '其他'];
        var cat = '全部', q = '';

        el.innerHTML = '<p class="demo-desc">按类目筛选，或直接输入指令、英文全称、关键字（试试 <code class="inl">lea</code>、<code class="inl">move</code>、<code class="inl">subtract</code>、<code class="inl">above</code>、<code class="inl">溢出</code>）。★ 越多，出现频率越高。</p>'
          + '<input class="demo-input" data-q type="text" placeholder="搜索指令 / 英文 / 用途…" autocomplete="off">'
          + '<div class="row" data-cats style="margin-top:9px"></div>'
          + '<div class="table-wrap" style="margin-top:10px"><table><thead><tr>'
          + '<th style="width:41%">指令 · 英文全称</th><th>作用与考点</th><th style="width:60px">频率</th>'
          + '</tr></thead><tbody data-body></tbody></table></div>'
          + '<p class="demo-note" data-cnt></p>';

        var body = el.querySelector('[data-body]');
        var cnt = el.querySelector('[data-cnt]');

        el.querySelector('[data-cats]').innerHTML = CATS.map(function (c) {
          return '<button class="chip' + (c === cat ? ' on' : '') + '" data-cat="' + c + '">' + c + '</button>';
        }).join('');

        function render() {
          var list = OPS.filter(function (o) {
            if (cat !== '全部' && o.k !== cat) return false;
            if (!q) return true;
            return (o.i + ' ' + (o.en || '') + ' ' + o.d + ' ' + o.k).toLowerCase().indexOf(q) > -1;
          });
          body.innerHTML = list.length ? list.map(function (o) {
            return '<tr><td><code>' + o.i + '</code>'
              + (o.en ? '<span class="op-en">' + o.en + '</span>' : '')
              + '</td><td>' + o.d + '</td>'
              + '<td style="color:#94620f;font-size:11px;white-space:nowrap">' + new Array(o.h + 1).join('★') + '</td></tr>';
          }).join('') : '<tr><td colspan="3" style="color:#79818c">没有匹配的指令，换个关键词试试。</td></tr>';
          cnt.textContent = '共 ' + list.length + ' 条' + (cat === '全部' && !q ? '，总计 ' + OPS.length + ' 条' : '（已筛选）');
        }

        el.addEventListener('click', function (e) {
          var b = e.target.closest('[data-cat]');
          if (!b) return;
          cat = b.getAttribute('data-cat');
          el.querySelectorAll('[data-cat]').forEach(function (x) { x.classList.toggle('on', x === b); });
          render();
        });
        el.querySelector('[data-q]').addEventListener('input', function (e) {
          q = e.target.value.trim().toLowerCase();
          render();
        });
        render();
      }
    }
  ],
  sections: [
    {
      id: 'registers', title: '寄存器与操作数',
      blocks: [
        { t: 'p', html: 'x86-64 有 16 个通用寄存器，每个 64 位，且都有更短的名字指向低位：`%rax` / `%eax` / `%ax` / `%al` 分别是 64/32/16/8 位。写 32 位子寄存器会**自动把高 32 位清零**，这是 x86-64 与 32 位时代的重要差别。' },
        { t: 'table', head: ['64 位', '32 位', '用途 · 名字由来'], rows: [
          ['%rax', '%eax', '返回值；也可作累加器<span class="op-en">accumulator</span>'],
          ['%rbx', '%ebx', '被调用者保存，常用作基址<span class="op-en">base</span>'],
          ['%rcx', '%ecx', '第 4 个参数；循环计数<span class="op-en">counter</span>'],
          ['%rdx', '%edx', '第 3 个参数；乘除法的高位<span class="op-en">data</span>'],
          ['%rsi / %rdi', '%esi / %edi', '第 2 / 第 1 个参数；字符串源 / 目的<span class="op-en">source index / destination index</span>'],
          ['%rsp', '%esp', '栈指针，永远指向栈顶（最低地址）<span class="op-en">stack pointer</span>'],
          ['%rbp', '%ebp', '帧指针，被调用者保存<span class="op-en">base pointer（frame pointer）</span>'],
          ['%r8 ~ %r15', '%r8d ~ %r15d', '第 5、6 个参数及通用<span class="op-en">无历史名字，x86-64 新增</span>']
        ] },
        { t: 'p', html: '指令的操作数有三种：**立即数**（`$0x10`）、**寄存器**（`%rax`）、**内存引用**（`(%rax)`）。最通用的是带比例变址的寻址模式 `D(Rb, Ri, S)`，它计算地址 `Rb + Ri*S + D`，其中 S 只能是 1、2、4、8。数组访问、结构体字段、局部变量都靠它一次算完。' },
        { t: 'fig', svg: '<svg viewBox="0 0 660 168" width="660" role="img" aria-label="寻址模式">'
          + '<text x="14" y="24" font-size="12" fill="#1b1e23">D(Rb, Ri, S) → 内存地址 = Rb + Ri × S + D</text>'
          + '<rect x="14" y="44" width="120" height="40" rx="6" fill="#fbf1e8" stroke="#d8c3ab"/><text x="74" y="69" font-size="12" fill="#7a3b12" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">D 偏移</text>'
          + '<text x="146" y="69" font-size="15" fill="#8b8477">+</text>'
          + '<rect x="162" y="44" width="130" height="40" rx="6" fill="#eaf1f8" stroke="#c2d6e8"/><text x="227" y="69" font-size="12" fill="#1f4e79" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">Rb 基址</text>'
          + '<text x="304" y="69" font-size="15" fill="#8b8477">+</text>'
          + '<rect x="320" y="44" width="120" height="40" rx="6" fill="#e9f4ee" stroke="#bfdccd"/><text x="380" y="69" font-size="12" fill="#1f6b50" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">Ri 变址</text>'
          + '<text x="452" y="69" font-size="15" fill="#8b8477">×</text>'
          + '<rect x="468" y="44" width="76" height="40" rx="6" fill="#f0edf8" stroke="#d8d0ea"/><text x="506" y="69" font-size="12" fill="#5a4a8a" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">S∈{1,2,4,8}</text>'
          + '<text x="14" y="112" font-size="11.5" fill="#79818c">例：8(%rdx,%rcx,4) 表示 *(int*)(%rdx + %rcx*4 + 8)，这正是 a[i] 在 int 数组中的地址</text>'
          + '<text x="14" y="136" font-size="11.5" fill="#79818c">比例因子 S 的存在，就是为了让「指针 + 下标 × 元素大小」一条指令完成</text>'
          + '<text x="14" y="158" font-size="11.5" fill="#79818c">lea 指令只做这个地址计算而不访问内存，因此常被编译器当作「三次加乘」的算术指令使用</text>'
          + '</svg>' },
        { t: 'note', kind: 'key', title: 'AT&T 语法的顺序', html: 'AT&T 汇编是「源, 目的」的顺序，与 Intel 语法相反。`movq $1, %rax` 是把 1 放进 %rax；`cmpq $5, %rcx` 是计算 `%rcx − 5`。读汇编时先确认语法风格，否则逻辑会整体反过来。' }
      ]
    },
    {
      id: 'data-mov', title: '数据传送与算术运算',
      blocks: [
        { t: 'p', html: '`mov` 系列按操作数宽度分：`movb`（1 字节）、`movw`（2）、`movl`（4）、`movq`（8）。扩展传送有两条专线：`movz`（零扩展）与 `movs`（符号扩展），例如 `movslq %eax, %rax` 把 32 位有符号数扩展到 64 位。' },
        { t: 'table', head: ['指令', '效果', '说明'], rows: [
          ['movq src, dst<span class="op-en">MOVE quadword</span>', 'dst ← src', '传送，不影响标志位'],
          ['movzbq / movsbq<span class="op-en">MOVE with Zero / Sign extension</span>', '零扩展 / 符号扩展', '小类型装入大寄存器'],
          ['leaq D(Rb,Ri,S), dst<span class="op-en">Load Effective Address</span>', 'dst ← 地址', '不访存，可做算术'],
          ['addq / subq<span class="op-en">ADD / SUBtract</span>', 'dst ← dst ± src', '设置 CF/ZF/SF/OF'],
          ['imulq src, dst<span class="op-en">Integer MULtiply</span>', 'dst ← dst × src', '补码乘法，取低位'],
          ['idivq src<span class="op-en">Integer DIVide</span>', 'rdx:rax ÷ src', '商在 rax，余数在 rdx，需先 cqto'],
          ['andq / orq / xorq<span class="op-en">AND / OR / eXclusive OR</span>', '按位运算', 'xorq %rax,%rax 是清零的惯用法'],
          ['salq / sarq / shrq<span class="op-en">Shift Arithmetic Left / Arithmetic Right / SHift Right</span>', '左移 / 算术右移 / 逻辑右移', '移位量对 64 取模']
        ] },
        { t: 'code', lang: 'asm', title: '一个完整的函数：算术 + 访存', code: String.raw`// long f(long *p, long i) { return p[i] + 3; }
f:
    movq    (%rdi,%rsi,8), %rax   # %rax = p[i]，8 是 long 的大小
    addq    $3, %rax              # +3
    ret

// 编译器常用 lea 做「乘法加法」：
// x * 5  →  leaq (%rdi,%rdi,4), %rax` },
        { t: 'note', kind: 'tip', title: '为什么 lea 会出现在算术里', html: '`leaq 8(%rdx,%rcx,4), %rax` 只算地址不读内存，因此可以当作 `rax = rdx + rcx*4 + 8` 使用。编译器用它替代「乘法 + 加法」两条指令，这是读反汇编时最常见的「看不懂」之一。' }
      ]
    },
    {
      id: 'control', title: '条件码与控制流',
      blocks: [
        { t: 'p', html: 'CPU 没有「if」指令。它有的是几个标志位（CSAPP 只关心其中四个，第五个 PF 是 x86 的历史遗留），以及根据标志位跳转的指令。算术和逻辑指令会顺带设置标志位：' },
        { t: 'table', head: ['标志', '含义', '设置时机'], rows: [
          ['CF', '进位 / 借位<span class="op-en">Carry Flag</span>', '无符号溢出（最高位向上进位）'],
          ['ZF', '零标志<span class="op-en">Zero Flag</span>', '结果为 0'],
          ['SF', '符号标志<span class="op-en">Sign Flag</span>', '结果为负（最高位为 1）'],
          ['OF', '溢出标志<span class="op-en">Overflow Flag</span>', '补码溢出（正+正得负，或负+负得正）'],
          ['PF', '奇偶标志<span class="op-en">Parity Flag（低频考点，仅 x86 保留）</span>', '结果最低字节中 1 的个数为偶数']
        ] },
        { t: 'p', html: '`cmp` 与 `test` 是「只设标志、不存结果」的减法与与运算。之后用 `set` 系列把标志变成字节，或用 `j` 系列跳转。判断有符号比较必须同时看 SF 与 OF：`jg` 的条件是 `ZF=0 且 SF=OF`。' },
        { t: 'code', lang: 'asm', title: 'if-else 的标准形态', code: String.raw`// long absdiff(long x, long y) { return x > y ? x-y : y-x; }
absdiff:
    cmpq    %rsi, %rdi     # 比较 x 与 y
    jle     .Lelse         # x <= y 则跳
    movq    %rdi, %rax
    subq    %rsi, %rax
    ret
.Lelse:
    movq    %rsi, %rax
    subq    %rdi, %rax
    ret` },
        { t: 'p', html: '现代编译器更偏爱**条件传送**（`cmov`）而不是分支：把两个分支都算出来，再用条件选择。这样避免了分支预测失败的代价，也避免了「分支不可预测时性能骤降」。但 `cmov` 不能用于有副作用或可能出错的计算（例如解引用空指针）。' },
        { t: 'demo', i: 0 },
        { t: 'p', html: '上机单步走一遍就明白：`cmpq $5, %rcx` 之后，标志位是「减法结果的快照」；`jg` 只是在读这张快照。**条件跳转的本质是一个查表动作**，不是逻辑判断。' }
      ]
    },
    {
      id: 'loops', title: '循环与 switch',
      blocks: [
        { t: 'p', html: '所有循环最终都变成「条件跳转 + 无条件跳转」。do-while 最自然（先执行后判断），while 与 for 通常会先做一次跳转到条件判断处（guarded-do），或者复制一份条件到循环末尾。' },
        { t: 'code', lang: 'asm', title: '形态一：先判断（while 的直译）', code: String.raw`# while (i < n) { sum += a[i]; i++; }
# %rdi = a, %rsi = i, %rdx = n, %rax = sum
.Ltest:
    cmpq    %rdx, %rsi      # 计算 i - n
    jge     .Ldone          # i >= n 就退出
    addq    (%rdi,%rsi,8), %rax
    addq    $1, %rsi
    jmp     .Ltest          # 每轮多一条 jmp
.Ldone:
    ret` },
        { t: 'code', lang: 'asm', title: '形态二：guarded-do（-O2 常见）', code: String.raw`# 入口先判断一次（guard），之后把判断挪到循环体末尾
    cmpq    %rdx, %rsi
    jge     .Ldone2         # 一次都不执行的情况
.Lloop:
    addq    (%rdi,%rsi,8), %rax
    addq    $1, %rsi
    cmpq    %rdx, %rsi
    jl      .Lloop          # 末尾判断，省掉每轮一条 jmp
.Ldone2:
    ret` },
        { t: 'p', html: '`switch` 是唯一会被编译成**跳转表**的控制结构：当 case 值密集时，编译器生成一张「case 值 → 代码地址」的表，一句 `jmp *table(,%rdi,8)`（objdump 里显示为 `jmpq`）直接跳过去，复杂度 O(1)。如果 case 值稀疏，则退化为比较链。' },
        { t: 'note', kind: 'tip', title: '从汇编反推源码', html: '看到 `jmp *.L4(,%rax,8)` 这种带比例变址的间接跳转，基本可以断定源码里有一个密集的 switch。看到一长串 `cmp` + `je`，说明 case 值很稀疏。' }
      ]
    },
    {
      id: 'procedures', title: '过程调用与栈帧',
      blocks: [
        { t: 'p', html: '函数调用需要三件事：**传参、转移控制、保存现场**。x86-64 的约定是：前 6 个整型/指针参数放 `%rdi, %rsi, %rdx, %rcx, %r8, %r9`，多余的压栈；返回值放 `%rax`；`call` 把返回地址压栈并跳到目标，`ret` 弹出返回地址。' },
        { t: 'fig', svg: '<svg viewBox="0 0 660 300" width="660" role="img" aria-label="栈帧布局">'
          + '<text x="14" y="18" font-size="11" fill="#9aa3ac">高地址</text>'
          + '<rect x="90" y="26" width="330" height="40" rx="5" fill="#f7f5ee" stroke="#ddd8c9"/><text x="104" y="51" font-size="11.5" fill="#5b5648">调用者（caller）的栈帧</text>'
          + '<rect x="90" y="72" width="330" height="38" rx="5" fill="#fbf1e8" stroke="#d8c3ab"/><text x="104" y="96" font-size="11.5" fill="#7a3b12">第 7 个及之后的参数</text>'
          + '<rect x="90" y="116" width="330" height="38" rx="5" fill="#fdf4e3" stroke="#eeddbd"/><text x="104" y="140" font-size="11.5" fill="#94620f">返回地址（call 指令压入）</text>'
          + '<rect x="90" y="160" width="330" height="42" rx="5" fill="#eaf1f8" stroke="#c2d6e8"/><text x="104" y="186" font-size="11.5" fill="#1f4e79">保存的 %rbp / %rbx / %r12–%r15</text>'
          + '<rect x="90" y="208" width="330" height="52" rx="5" fill="#e9f4ee" stroke="#bfdccd"/><text x="104" y="230" font-size="11.5" fill="#1f6b50">局部变量、临时值、对齐填充</text><text x="104" y="248" font-size="10.5" fill="#5c8570">（编译器按需分配，不总是画得这么整齐）</text>'
          + '<text x="14" y="288" font-size="11" fill="#9aa3ac">低地址</text>'
          + '<line x1="70" y1="266" x2="440" y2="266" stroke="#1f4e79" stroke-width="1.4"/>'
          + '<text x="446" y="270" font-size="11.5" fill="#1f4e79" font-family="ui-monospace,Consolas,monospace">%rsp（栈顶，永远指向最低地址）</text>'
          + '<text x="446" y="60" font-size="11" fill="#79818c">栈向低地址增长</text>'
          + '<path d="M430 74 L430 96" stroke="#b9b3a3" stroke-width="1.2" marker-end="url(#a2)"/>'
          + '<defs><marker id="a2" markerWidth="7" markerHeight="7" refX="3.5" refY="6" orient="auto"><path d="M0 0 L7 0 L3.5 7 z" fill="#b9b3a3"/></marker></defs>'
          + '</svg>', caption: 'call 之前 %rsp 在上方；call 压入返回地址后 %rsp 下移 8 字节。' },
        { t: 'p', html: '寄存器分成两类，这是**调用约定**的核心：**调用者保存**（caller-saved，如 `%rax, %rdi–%r11`）意味着被调用的函数可以随意改写，调用者若要保留必须自己压栈；**被调用者保存**（callee-saved，如 `%rbx, %rbp, %r12–%r15`）意味着函数若要用这些寄存器，必须先把原值存回栈、返回前恢复。' },
        { t: 'code', lang: 'asm', title: '叶子函数与非叶子函数', code: String.raw`// 叶子函数可以不建栈帧，直接用 red zone（%rsp 以下 128 字节）
square:
    imulq   %rdi, %rdi
    movq    %rdi, %rax
    ret

// 需要调用别人的函数，必须对齐 %rsp 到 16 字节
caller:
    subq    $8, %rsp        # 进入时 %rsp ≡ 8 (mod 16)，这里补齐
    call    square
    addq    $8, %rsp
    ret` },
        { t: 'note', kind: 'warn', title: '递归与栈溢出', html: '每次递归都消耗一个栈帧。默认栈上限约 8 MB，深递归（比如未优化的递归求斐波那契）会触发 SIGSEGV。注意：**栈溢出**（stack overflow）与**缓冲区溢出**（buffer overflow）是两件不同的事，后者是越界写覆盖了栈上的数据。' }
      ]
    },
    {
      id: 'data', title: '数组、结构体与缓冲区溢出',
      blocks: [
        { t: 'p', html: '**数组**在内存中连续存放，元素地址 = 基址 + 下标 × 元素大小。C 不检查下标，`a[i]` 就是一条 `mov (%rdi,%rsi,8), %rax`；越界不会报错，只会读到别的变量。' },
        { t: 'p', html: '**结构体**的字段按声明顺序排列，但编译器会插入**填充**（padding）以满足对齐要求：每个字段的偏移必须是其自身大小的倍数，结构体总大小是最大对齐数的倍数。调整字段顺序（大的放前面）常常能省下可观的内存。' },
        { t: 'table', head: ['类型', '大小', '对齐'], rows: [
          ['char', '1', '1'],
          ['short', '2', '2'],
          ['int / float', '4', '4'],
          ['long / double / 指针', '8', '8'],
          ['struct { char c; int i; }', '8（1 + 3 填充 + 4）', '4']
        ] },
        { t: 'p', html: '**缓冲区溢出**是系统安全史上最重要的一类漏洞。当程序把不受限的输入写进固定大小的栈数组时，多出的字节会顺着高地址方向覆盖保存的寄存器、返回地址，攻击者可以借此改变程序的控制流。' },
        { t: 'code', lang: 'c', title: '一个教科书式的漏洞', code: String.raw`void echo() {
    char buf[8];
    gets(buf);        // 无限读取，编译器已禁止使用
    puts(buf);
}
// 输入 40 个字节：前 8 个填满 buf，接着覆盖保存的寄存器，
// 再往后就盖住返回地址。ret 时跳到攻击者指定的位置。

// 现代防护：
// 1) 栈保护 canary（-fstack-protector）：返回地址前放随机值，返回前校验
// 2) 不可执行栈 NX（-z noexecstack）
// 3) 地址随机化 ASLR
// 4) 安全函数：fgets(buf, sizeof buf, stdin) / strncpy / snprintf` },
        { t: 'note', kind: 'key', title: '写代码时的三条硬规则', html: '① 任何来自外部的数据都当作不可信长度；② 用 `sizeof` 而非手写常量作为上限；③ 优先用 `snprintf` 而不是 `sprintf`。这三条能挡掉绝大多数可利用的溢出。' },
        { t: 'note', kind: 'link', title: '这一章通向哪里', html: '你刚看到的指令序列，第 3 章会把它拆成取指、译码、执行、访存、写回五个阶段，并讨论流水线冒险；第 5 章会解释 `call` 的目标地址在链接时如何被重定位；第 6 章会说明段错误其实是异常控制流把控制权交给了内核；第 7 章会告诉你栈的地址是虚拟的。' }
      ]
    },
    {
      id: 'opcodes', title: '常考指令速查',
      blocks: [
        { t: 'p', html: '这一节不引入新概念，只把第 3 章里出现频率最高、也最容易在考试和面试里被问到的指令集中起来。用法是「先按类目过一遍，做题时再回来查」。下面这张表可以筛选和搜索；每条指令下面那行灰色小字就是它的**英文全称和缩写来源**。' },
        { t: 'demo', i: 1 },
        { t: 'p', html: '看表之前先记住一件事：x86 的助记符不是几十个彼此无关的单词，而是**「动词 + 后缀」拼出来的**。认出动词就知道它干什么，认出后缀就知道它处理多宽、按哪种符号解释。三张拼装规则表认下来，上面 47 条其实只剩十几个词根。' },
        { t: 'table', head: ['动词', '英文全称', '它做什么'], rows: [
          ['mov', 'move', '搬数据（源 → 目的）'],
          ['lea', 'load effective address', '只算地址、不访存'],
          ['add / sub', 'add / subtract', '加 / 减'],
          ['imul / idiv', 'integer multiply / integer divide', '有符号乘 / 除（i = integer）'],
          ['mul / div', 'multiply / divide', '无符号乘 / 除（没有 i 就是无符号）'],
          ['and / or / xor / not', 'and / or / exclusive or / not', '按位与、或、异或、取反'],
          ['sal / sar / shr', 'shift arithmetic left / shift arithmetic right / shift right', '左移 / 算术右移 / 逻辑右移'],
          ['cmp', 'compare', '做减法、只留标志'],
          ['test', 'test', '做与、只留标志'],
          ['set', 'set byte', '按标志写 1 个字节'],
          ['j', 'jump', '跳转'],
          ['cmov', 'conditional move', '条件搬移（不跳转）'],
          ['call / ret', 'call / return', '调用 / 返回'],
          ['push / pop', 'push / pop', '压栈 / 出栈']
        ] },
        { t: 'table', head: ['后缀', '英文', '含义'], rows: [
          ['b', 'byte', '1 字节（8 位）'],
          ['w', 'word', '2 字节（16 位）—— x86 里 word 特指 16 位，不是「一个字」的直觉'],
          ['l', 'long', '4 字节（32 位），也叫 doubleword / dword'],
          ['q', 'quadword', '8 字节（64 位），quad = 4，即 4 个 word。控制转移也用它：jmpq / callq / retq'],
          ['*（在 jmp 后）', 'indirect', '间接跳转：操作数是「地址的地址」，不是目标地址本身'],
          ['s（movs 中）', 'sign', '符号扩展，高位补符号位'],
          ['z（movz 中）', 'zero', '零扩展，高位补 0'],
          ['t（cltq / cqto）', 'to', '「从…到…」：Convert Long To Quad'],
          ['o（cqto）', 'octoword', '16 字节 = 128 位（8 个 word）'],
          ['无后缀', '—', '宽度由操作数推断，如 ret / nop / leave']
        ] },
        { t: 'table', head: ['条件后缀', '英文', '成立条件'], rows: [
          ['e / z', 'equal / zero', 'ZF = 1（相等、结果为零）'],
          ['ne / nz', 'not equal / not zero', 'ZF = 0'],
          ['s / ns', 'sign / not sign', 'SF = 1 / SF = 0（结果为负 / 非负）'],
          ['g / ge', 'greater / greater or equal', '有符号 >、>='],
          ['l / le', 'less / less or equal', '有符号 <、<='],
          ['a / ae', 'above / above or equal', '无符号 >、>='],
          ['b / be', 'below / below or equal', '无符号 <、<=']
        ] },
        { t: 'note', kind: 'tip', title: '为什么有符号用 g / l，无符号用 a / b', html: '这是最好用的记忆钩子：**g / l 来自 greater / less**（大于、小于，数学上的比较），**a / b 来自 above / below**（高于、低于，像比地址高低）。早期汇编里无符号比较多用于地址，地址只有「高一点 / 低一点」而没有「负数」，于是沿用了 above / below。看到 `ja` 就想「地址更高」，看到 `jg` 就想「数值更大」，两者不会混。' },
        { t: 'note', kind: 'key', title: 'jmpq / callq / retq 里的 q 是什么', html: '在 objdump 的输出里你会看到 <b>jmpq</b>、<b>callq</b>、<b>retq</b>，它们不是新指令，就是 jmp / call / ret 加上了宽度后缀 <b>q = quadword（8 字节）</b>，和 `movq` 的 q 完全同源——表示这次控制转移用的是 <b>64 位地址</b>。<br><br>为什么跳转也要标宽度？因为 AT&T 语法里 `jmp *%rax` 这类<b>间接</b>跳转有 jmpw / jmpl / jmpq 三种写法，操作数宽度决定取几位地址、高位要不要截断（jmpl 会把高 32 位清掉）。写全后缀最不容易出错。<br><br>一个实用差别：<b>`gcc -S` 生成的 .s 文件里写 `jmp` / `call` / `ret`</b>，<b>`objdump -d` 反汇编出来写 `jmpq` / `callq` / `retq`</b>。两者指同一批机器码，只是工具习惯不同，不要以为是两种指令。' },
        { t: 'p', html: '有符号与无符号的分岔是这一章最容易翻车的地方。`cmp` 只负责做减法、留下标志位，至于该用哪条 `j` 指令，取决于**你按有符号还是无符号解释这些位**：' },
        { t: 'table', head: ['比较关系（cmp S2, S1）', '有符号跳转', '无符号跳转', '跳转条件'], rows: [
          ['S1 > S2', 'jg<span class="op-en">Greater</span>', 'ja<span class="op-en">Above</span>', '有符号：ZF=0 且 SF=OF　／　无符号：CF=0 且 ZF=0'],
          ['S1 >= S2', 'jge<span class="op-en">Greater or Equal</span>', 'jae<span class="op-en">Above or Equal</span>', '有符号：SF=OF　／　无符号：CF=0'],
          ['S1 < S2', 'jl<span class="op-en">Less</span>', 'jb<span class="op-en">Below</span>', '有符号：SF≠OF　／　无符号：CF=1'],
          ['S1 <= S2', 'jle<span class="op-en">Less or Equal</span>', 'jbe<span class="op-en">Below or Equal</span>', '有符号：ZF=1 或 SF≠OF　／　无符号：CF=1 或 ZF=1'],
          ['S1 == S2', 'je / jz<span class="op-en">Equal / Zero</span>', 'je / jz<span class="op-en">两者同名</span>', 'ZF=1（两者相同）'],
          ['S1 != S2', 'jne / jnz<span class="op-en">Not Equal / Not Zero</span>', 'jne / jnz<span class="op-en">两者同名</span>', 'ZF=0（两者相同）']
        ] },
        { t: 'note', kind: 'warn', title: '六个最容易记错的地方', html: '① <b>lea 不访存</b>，它算的是地址，可以当加法器用；<br>② <b>movl 写 32 位寄存器会清零高 32 位</b>，这是 x86-64 的特性，不是 bug；<br>③ <b>cmp 做减法，test 做与</b>，两者都不保存结果，只留标志；<br>④ <b>sar 补符号位、shr 补 0</b>，有符号数右移误用 shr 会得到错误的正数；<br>⑤ <b>jg 看 SF/OF，ja 看 CF</b>，判断依据不同，不能互换；<br>⑥ <b>idivq 之前必须 cqto</b>（有符号）或清 %rdx（无符号），否则高 64 位是脏值，商直接出错。' },
        { t: 'note', kind: 'tip', title: '给一段汇编，按这个顺序读', html: '① 先看有没有 <b>函数序/尾声</b>（push %rbp / sub $N,%rsp / leave / ret），确定栈帧范围；② 再看 <b>参数寄存器</b>（%rdi %rsi %rdx %rcx %r8 %r9）和它们在循环里被谁改写；③ 找到 <b>cmp / test</b> 与紧随其后的 <b>j</b> 指令，配对成「条件 → 去向」；④ 最后看 <b>访存</b>（(%rdi,%rsi,8) 这类），把数组下标和元素大小对上。四步走完，一段 20 行的汇编基本就还原成 C 了。' },
        { t: 'note', kind: 'key', title: '一句总纲', html: '**传送看宽度，算术看标志，跳转分有无符号，除法先扩符号，栈每次动 8 字节。** 这五句话覆盖了这一章 80% 的考点。' },
        { t: 'note', kind: 'link', title: '与其它章节的接口', html: '这些指令在第 3 章会被拆进五级流水线（`cmp` 与 `j` 之间的数据冒险就是 load-use 停顿的经典来源）；第 5 章会讲 `call` 的相对位移如何在链接期确定；第 7 章会解释为什么 `ret` 读到的返回地址来自虚拟内存；第 8 章会看到 `syscall` 这条指令如何把控制权交给内核。' }
      ]
    }
  ],
  terms: [
    { term: 'ISA', en: 'Instruction Set Architecture', def: '指令集体系结构：指令、寄存器、寻址方式与调用约定的总和，是软硬件的接口。' },
    { term: '寄存器', en: 'register', def: 'CPU 内部的定长存储单元，x86-64 有 16 个 64 位通用寄存器。' },
    { term: '寻址模式', en: 'addressing mode', def: 'D(Rb,Ri,S) = Rb + Ri×S + D，一条指令完成基址、变址与偏移的组合。' },
    { term: '条件码', en: 'condition codes', def: 'CF/ZF/SF/OF 四个标志位，记录上一条算术指令结果的属性，供条件跳转与 set 使用。' },
    { term: '条件传送', en: 'conditional move', def: 'cmov 根据标志位选择数据而非跳转，避免分支预测失败的开销。' },
    { term: '跳转表', en: 'jump table', def: 'switch 的 O(1) 实现：一张代码地址数组，用 case 值作下标间接跳转。' },
    { term: '栈帧', en: 'stack frame', def: '一次函数调用在栈上占用的区域，含参数、返回地址、保存的寄存器和局部变量。' },
    { term: '调用约定', en: 'calling convention', def: '参数与返回值放哪、哪些寄存器由谁保存、栈如何对齐的规则。' },
    { term: '被调用者保存', en: 'callee-saved', def: '%rbx、%rbp、%r12–%r15 由被调用函数负责保存与恢复。' },
    { term: '缓冲区溢出', en: 'buffer overflow', def: '越界写入覆盖相邻内存（如返回地址），可被利用劫持控制流。' },
    { term: '栈保护', en: 'stack canary', def: '在返回地址前放置随机值，函数返回前校验，检测到覆盖即终止进程。' },
    { term: '填充', en: 'padding', def: '为满足对齐要求而在字段之间插入的无用字节。' }
  ],
  takeaway: [
    'C 的所有控制结构都归结为「算标志位 + 条件跳转」。',
    'call/ret 只是压栈与弹栈；栈帧是编译器为你画的草图，不是硬件强制。',
    '参数前 6 个走寄存器，返回地址在栈上，栈向低地址增长。',
    '数组访问 = 基址 + 下标 × 元素大小，没有边界检查。',
    '缓冲区溢出之所以危险，是因为栈上同时放着数据和控制流信息。'
  ],
  quiz: [
    {
      q: '`cmpq $5, %rcx` 这条指令做了什么？',
      opts: ['把 5 存入 %rcx', '计算 %rcx − 5，只更新标志位', '计算 5 − %rcx，只更新标志位', '比较两个寄存器的地址'],
      a: 1,
      exp: 'AT&T 语法中 cmp 的源在前、目的在后，它执行「目的 − 源」，即 %rcx − 5，结果丢弃，只设置 CF/ZF/SF/OF。'
    },
    {
      q: '有符号比较 `x > y` 跳转（jg）成立的条件是？',
      opts: ['ZF=1', 'SF=1 且 OF=0', 'ZF=0 且 SF=OF', 'CF=0 且 ZF=0'],
      a: 2,
      exp: 'jg 表示「大于」，需要结果非零（ZF=0）且没有发生使符号失真的溢出（SF=OF）。jl 则是 SF≠OF。'
    },
    {
      q: '调用函数时，返回地址由谁、在什么时候放到栈上？',
      opts: ['调用者在 call 之前用 push 放入', 'call 指令自动压入', '被调用者在函数开头压入', '由编译器在栈帧中预留'],
      a: 1,
      exp: 'call 指令把下一条指令的地址压栈，然后跳转；ret 从栈顶弹出这个地址并跳回。这是硬件行为，不依赖编译器。'
    },
    {
      q: '下列哪个寄存器是被调用者保存（callee-saved）的？',
      opts: ['%rax', '%rdi', '%rbx', '%r10'],
      a: 2,
      exp: '%rbx、%rbp、%r12–%r15 由被调用函数负责保存与恢复；%rax、%rdi、%r10 等属于调用者保存。'
    },
    {
      q: '结构体 `struct { char c; int i; }` 在 64 位 x86 上占多少字节？',
      opts: ['5', '8', '4', '12'],
      a: 1,
      exp: 'int 需要 4 字节对齐，因此 c 之后插入 3 字节填充，i 从偏移 4 开始，总大小 8。把 int 放在前面则只需 8 字节不变，但多个小字段时顺序就很重要。'
    },
    {
      q: '`leaq 8(%rdx,%rcx,4), %rax` 的效果是？',
      opts: ['读取内存地址 rdx+rcx*4+8 处的值', '计算 rdx + rcx*4 + 8 存入 rax', '把 rdx 与 rcx 相加后左移 3 位', '非法指令'],
      a: 1,
      exp: 'lea 只做地址计算，不访问内存。所以它常被编译器当作「乘法加法」指令使用，这里等价于 rax = rdx + rcx*4 + 8。'
    },
    {
      q: '`cmpq %rsi, %rdi` 之后，要把两者当作**无符号数**判断 `%rdi > %rsi`，该用哪条指令？',
      opts: ['jg', 'ja', 'jl', 'jb'],
      a: 1,
      exp: '无符号「大于」用 ja（CF=0 且 ZF=0）；jg 是有符号比较，看 SF 与 OF。同一组标志位，按有符号还是无符号解释，对应两组完全不同的 j 指令——这正是本节对照表要解决的事。'
    },
    {
      q: '执行 `idivq %rcx` 之前，为什么通常要先执行 `cqto`？',
      opts: [
        '为了把 %rcx 清零，避免除零',
        '为了把 %rax 符号扩展到 %rdx:%rax，保证 128 位被除数是完整的',
        '为了保存 %rax 的原值',
        '为了让除法变成无符号运算'
      ],
      a: 1,
      exp: 'idivq 把 %rdx:%rax 当作 128 位被除数。%rdx 若是脏值，被除数就错了，商可能溢出并触发 #DE（表现为 SIGFPE）。无符号除法对应的是 xor %edx, %edx 清零。'
    },
    {
      q: '执行 `movl $1, %eax` 之后，`%rax` 的值是？',
      opts: [
        '0x0000000000000001',
        '0xFFFFFFFF00000001',
        '高 32 位保持原值，只改低 32 位',
        '取决于 %rax 之前的符号位'
      ],
      a: 0,
      exp: 'x86-64 规定：写 32 位子寄存器会自动把高 32 位清零，所以 %rax = 1。注意 movb / movw 不具备这个性质，只有 32 位写入才有。'
    },
    {
      q: 'objdump 输出里出现 `jmpq *0x0(,%rax,8)`，其中的 q 表示什么？',
      opts: [
        '这条跳转会循环执行 4 次',
        '操作数（跳转地址）是 8 字节，即 64 位',
        '跳转前把 8 个寄存器压栈',
        '这是一条 4 字节的相对跳转'
      ],
      a: 1,
      exp: 'q = quadword，8 字节，和 movq 的后缀同源：它说明这次取的是 64 位地址。间接跳转必须靠后缀区分 jmpw / jmpl / jmpq（jmpl 会把地址截断到 32 位）。objdump 写 jmpq、callq、retq，而 gcc -S 的 .s 里写 jmp、call、ret，两者是同一批指令。'
    }
  ]
});
