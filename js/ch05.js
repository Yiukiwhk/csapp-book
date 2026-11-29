window.CHAPTERS = window.CHAPTERS || [];
window.CHAPTERS.push({
  id: 'ch05', num: 5,
  title: '链接',
  subtitle: '从 .o 到可执行文件：符号、重定位与共享库',
  minutes: 50,
  tags: ['链接器', 'ELF', '符号解析', '重定位', '静态库', '共享库', 'PLT'],
  lead: '你写下的多个 .c 文件，是怎么变成「一个」程序的？把 `main` 里调用的 `printf` 接到库里的实现上，是谁干的？答案是链接器。它做两件事：决定每个符号用哪份定义，以及把代码里的地址空洞填上。本章把这两个动作拆开，并解释为什么"undefined reference"和"multiple definition"的报错总在你最不想看到的时候出现。',
  objectives: [
    '说出从 .c 到可执行文件的四个步骤与每步产物',
    '解释强符号、弱符号的解析规则，判断一次链接是否成功',
    '理解重定位在做什么，能计算一个 PC 相对引用的位移',
    '说明共享库为什么需要位置无关代码，GOT 与 PLT 各解决什么问题'
  ],
  demo: [
    {
      title: '符号解析：谁赢了？',
      mount: function (el) {
        var rows = [
          { sym: 'foo', desc: '函数', cells: ['ref', 'strong', 'weak'] },
          { sym: 'x', desc: '全局变量', cells: ['none', 'strong', 'weak'] },
          { sym: 'buf', desc: '全局数组', cells: ['ref', 'none', 'none'] }
        ];
        var MODS = ['main.o', 'foo.o', 'bar.o'];
        var OPTS = [['none', '无'], ['strong', '强定义'], ['weak', '弱定义'], ['ref', '引用']];
        var state = rows.map(function (r) { return r.cells.slice(); });

        el.innerHTML = '<p class="demo-desc">每个格子代表一个目标文件里该符号的状态。改完点「链接」，看看链接器的裁决。</p>'
          + '<div class="table-wrap" style="margin:0"><table style="font-size:12.5px"><thead><tr><th>符号</th>'
          + MODS.map(function (m) { return '<th>' + m + '</th>'; }).join('') + '</tr></thead><tbody data-tb></tbody></table></div>'
          + '<div class="row" style="margin-top:11px"><button class="btn primary" data-act="link">链接</button>'
          + '<button class="btn" data-act="reset">恢复默认</button></div>'
          + '<div data-out style="margin-top:11px"></div>';

        var tb = el.querySelector('[data-tb]');
        function paint() {
          tb.innerHTML = rows.map(function (r, ri) {
            return '<tr><td><b>' + r.sym + '</b><div class="dim" style="font-size:10.5px">' + r.desc + '</div></td>'
              + state[ri].map(function (v, ci) {
                return '<td><select data-r="' + ri + '" data-c="' + ci + '" style="font-size:11.5px;padding:2px 4px;border:1px solid #cfd8e3;border-radius:4px">'
                  + OPTS.map(function (o) { return '<option value="' + o[0] + '"' + (o[0] === v ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('')
                  + '</select></td>';
              }).join('') + '</tr>';
          }).join('');
        }

        function link() {
          var out = [], ok = true;
          rows.forEach(function (r, ri) {
            var strong = [], weak = [], refd = false;
            state[ri].forEach(function (v, ci) {
              if (v === 'strong') strong.push(MODS[ci]);
              if (v === 'weak') weak.push(MODS[ci]);
              if (v === 'ref') refd = true;
            });
            var line;
            if (strong.length > 1) {
              ok = false;
              line = '<span style="color:#a2382a">✗ 多重定义</span>：' + strong.join('、') + ' 都给出了强定义，链接器拒绝继续。';
            } else if (strong.length === 1) {
              line = '<span style="color:#1f6b50">✓ 选中 ' + strong[0] + ' 的强定义</span>'
                + (weak.length ? '，' + weak.join('、') + ' 的弱定义被忽略。' : '。');
            } else if (weak.length) {
              line = '<span style="color:#94620f">✓ 只有弱定义</span>，链接器按命令行顺序取第一个（' + weak[0] + '）。';
            } else if (refd) {
              ok = false;
              line = '<span style="color:#a2382a">✗ undefined reference</span>：有人引用它，但没有任何定义。';
            } else {
              line = '<span class="dim">未使用，忽略。</span>';
            }
            out.push('<div style="padding:5px 0;border-bottom:1px solid #eceae2;font-size:12.5px"><b class="mono">' + r.sym + '</b> — ' + line + '</div>');
          });
          el.querySelector('[data-out]').innerHTML = '<div style="padding:8px 11px;border-radius:7px;background:' + (ok ? '#e9f4ee' : '#fbeeea')
            + ';font-size:12.5px;color:' + (ok ? '#1f6b50' : '#a2382a') + ';font-weight:600;margin-bottom:6px">'
            + (ok ? '链接成功：生成可执行文件 a.out' : '链接失败：ld 报错，不生成可执行文件') + '</div>' + out.join('')
            + '<p class="demo-note">试一试：把 foo 的两个定义都设成强定义 → 多重定义；把 buf 全部设为「无」→ undefined reference；把 x 的强定义改成弱定义 → 变成「按顺序取第一个」。</p>';
        }

        el.addEventListener('change', function (e) {
          var s = e.target.closest('select[data-r]'); if (!s) return;
          state[+s.getAttribute('data-r')][+s.getAttribute('data-c')] = s.value;
        });
        el.addEventListener('click', function (e) {
          var b = e.target.closest('[data-act]'); if (!b) return;
          if (b.getAttribute('data-act') === 'reset') { state = rows.map(function (r) { return r.cells.slice(); }); paint(); }
          link();
        });
        paint(); link();
      }
    }
  ],
  sections: [
    {
      id: 'why', title: '为什么要链接',
      blocks: [
        { t: 'p', html: '把几百个源文件一次性编译成一个程序既不现实也不必要：编译变慢、无法复用、无法单独升级。**链接**（linking）让每个源文件独立编译成目标文件，再由链接器合并。它带来三个好处：**模块化**（改一个文件只重编一个）、**复用**（标准库只写一次）、**效率**（链接是构建期行为，运行时不额外开销）。' },
        { t: 'fig', svg: '<svg viewBox="0 0 680 130" width="680" role="img" aria-label="编译链接流程">'
          + '<defs><marker id="a5" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7 z" fill="#9fb0c0"/></marker></defs>'
          + [[10, 'hello.c', '源文件'], [126, '预处理器', 'cpp'], [242, '编译器', 'cc1'], [358, '汇编器', 'as'], [474, '链接器', 'ld'], [590, 'a.out', '可执行']].map(function (b, i) {
            return '<g><rect x="' + b[0] + '" y="34" width="92" height="46" rx="6" fill="' + (i === 5 ? '#e9f4ee' : '#eaf1f8') + '" stroke="' + (i === 5 ? '#bfdccd' : '#c2d6e8') + '"/>'
              + '<text x="' + (b[0] + 46) + '" y="54" font-size="11.5" fill="#1b1e23" text-anchor="middle">' + b[1] + '</text>'
              + '<text x="' + (b[0] + 46) + '" y="69" font-size="9" fill="#79818c" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">' + b[2] + '</text>'
              + (i < 5 ? '<line x1="' + (b[0] + 92) + '" y1="57" x2="' + (b[0] + 106) + '" y2="57" stroke="#9fb0c0" stroke-width="1.4" marker-end="url(#a5)"/>' : '')
              + '</g>';
          }).join('')
          + '<text x="358" y="100" font-size="10.5" fill="#79818c" text-anchor="middle">.s 汇编</text>'
          + '<text x="474" y="100" font-size="10.5" fill="#79818c" text-anchor="middle">.o 可重定位目标文件</text>'
          + '<text x="14" y="24" font-size="11" fill="#4b5560">gcc hello.c -o a.out 背后其实是四个程序在接力</text>'
          + '</svg>' },
        { t: 'p', html: '`gcc` 只是驱动程序：它依次调用预处理器（展开 `#include`、宏）、编译器（生成汇编）、汇编器（生成机器码，但地址还是未知）、链接器（合并并填地址）。' },
        { t: 'note', kind: 'key', title: '目标文件里是什么', html: '一个 **可重定位目标文件**（.o）不是完整的程序，它是一堆「半成品」：已经编译好的机器码、数据、以及一张**符号表**记录「我定义了哪些符号、我引用了哪些还不知道在哪的符号」。链接器的工作就是把多个半成品拼起来，并把所有空洞填上地址。' }
      ]
    },
    {
      id: 'elf', title: 'ELF：目标文件的解剖',
      blocks: [
        { t: 'p', html: 'Linux 使用 **ELF** 格式。它把文件切成若干**节**（section），每节有固定的用途。理解这些节的名字，能帮你在 `objdump`、`readelf`、`size` 的输出里迅速定位问题。' },
        { t: 'table', head: ['节', '内容', '备注'], rows: [
          ['.text', '已编译的机器码', '只读、可执行'],
          ['.rodata', '只读数据（字符串常量、跳转表）', '例如 printf 的格式串'],
          ['.data', '已初始化的全局/静态变量', '占用文件空间'],
          ['.bss', '未初始化或初始化为 0 的全局变量', '**不占文件空间**，运行时置零'],
          ['.symtab', '符号表：函数与全局变量的名字、地址、大小', '`-g` 之外也存在'],
          ['.rel.text / .rel.data', '重定位信息：哪些位置需要链接器回填', '链接后消失'],
          ['.debug', '调试信息（DWARF）', '`-g` 生成']
        ] },
        { t: 'code', lang: 'bash', title: '三个常用命令', code: String.raw`size a.out              # 看 text/data/bss 各占多少
nm a.out                # 列出符号：T=代码 D=数据 B=bss U=未定义
objdump -d a.out        # 反汇编
readelf -S a.out        # 列出所有节
readelf -r foo.o        # 看重定位项` },
        { t: 'note', kind: 'tip', title: '为什么 .bss 不占文件空间', html: '一个 `int a[1000000];` 的全局数组初始为 0，没必要在磁盘上存 4 MB 的零。链接器只记录「需要 4 MB 且全为零」，程序加载时由内核映射一块零页。这也是 `.bss` 与 `.data` 的本质区别。' }
      ]
    },
    {
      id: 'resolve', title: '符号解析：强符号与弱符号',
      blocks: [
        { t: 'p', html: '符号分三种：**全局符号**（非 static 的函数与全局变量，可被其他模块引用）、**外部符号**（本模块引用但别处定义）、**局部符号**（static，只在本模块可见）。链接器只关心前两种。' },
        { t: 'p', html: '全局符号又分为**强**与**弱**：函数和已初始化的全局变量是强符号；未初始化的全局变量是弱符号（`-fcommon` 时代的行为），用 `__attribute__((weak))` 可以显式声明弱符号。解析规则只有三条：' },
        { t: 'ol', items: [
          '**不允许**两个强符号同名——否则报 `multiple definition`。',
          '**强胜弱**：一个强定义 + 若干弱定义，选强定义，弱定义被丢弃。',
          '**多个弱符号**：任选一个（通常按命令行中目标文件的顺序取第一个）。'
        ] },
        { t: 'demo', i: 0 },
        { t: 'code', lang: 'c', title: '一个真实的坑', code: String.raw`// a.c
int x;            // 弱符号，但大小是 4
// b.c
double x = 1.0;   // 强符号，大小是 8
// 链接器选 b.c 的 8 字节定义，而 a.c 里的代码按 4 字节访问它
// → 读到的值莫名其妙（小端下低 4 字节恰好是 0，可能"看起来正常"）

// 解决：加 -fno-common（GCC 10 起为默认），或给所有全局变量加 static` },
        { t: 'note', kind: 'warn', title: '不报错的错误更危险', html: '多重定义会明确报错，而「弱符号被静默替换」不会。这也是为什么现代编译器默认 `-fno-common`：把未初始化全局变量也当作强符号，让冲突在链接期暴露。' }
      ]
    },
    {
      id: 'reloc', title: '重定位与静态库',
      blocks: [
        { t: 'p', html: '符号解析完成后，每个符号都有了唯一归属，但**地址还不知道**——因为最终的内存布局要等所有节合并后才确定。链接器的第二步是：合并同类型节、为每个节分配运行地址、然后**重定位**所有引用。' },
        { t: 'p', html: '重定位的本质是「打补丁」。编译器在 .o 里留下一条记录：这个位置需要填入符号 S 的地址，加上偏移 A，用某种方式计算（PC 相对还是绝对）。链接器按公式算出值写进去。' },
        { t: 'table', head: ['类型', '公式', '用途'], rows: [
          ['R_X86_64_PC32', 'S + A − P', 'PC 相对引用，如 call、jmp、RIP 相对寻址'],
          ['R_X86_64_32', 'S + A', '绝对 32 位地址，如全局数组指针'],
          ['R_X86_64_32S', 'S + A（符号扩展）', '绝对地址，允许负数偏移'],
          ['R_X86_64_PLT32', 'L + A − P', '调用共享库函数，经 PLT 跳转']
        ], caption: 'P 是补丁所在位置的地址，S 是符号地址，A 是加数（addend）。PC 相对的好处是位置无关：整块代码搬到哪里都能用。' },
        { t: 'p', html: '**静态库**（`.a`）只是把一堆 .o 打包成归档文件。链接器扫描库时**只抽取被引用到的成员**，所以最终程序不会包含整个 libc。这也带来一个经典陷阱：链接顺序很重要——被依赖的库必须放在依赖者之后，否则链接器扫描过它时还没有人引用它。' },
        { t: 'code', lang: 'bash', title: '静态库的构建与链接顺序', code: String.raw`gcc -c addvec.c multvec.c
ar rcs libvector.a addvec.o multvec.o

gcc -c main.c
gcc -static -o prog main.o ./libvector.a   # 库放最后
# 若写成 libvector.a main.o，会报 undefined reference

# 循环依赖时用分组强制多轮扫描
gcc -o prog main.o -Wl,--start-group liba.a libb.a -Wl,--end-group` },
        { t: 'note', kind: 'tip', title: '为什么 .a 要放在最后', html: '链接器从左到右单遍扫描。遇到 .a 时，它只抽取「当前未定义符号集合」里有的成员。如果 main.o 还没出现，未定义集合是空的，库里的东西一个都不会被抽出来。' }
      ]
    },
    {
      id: 'dynamic', title: '共享库、PIC 与 GOT/PLT',
      blocks: [
        { t: 'p', html: '静态链接把所有代码复制进可执行文件：每个程序一份 libc，磁盘和内存都浪费，库升级还得重新链接。**共享库**（`.so`）解决这个问题：代码只有一份，在加载或运行时映射到进程地址空间。' },
        { t: 'p', html: '代价是**地址不确定**。共享库被映射到哪个地址取决于 ASLR，编译器不能在编译期写死绝对地址。所以共享库必须编译成**位置无关代码**（PIC，`-fPIC`）：所有对外部符号的访问都通过一张表间接进行。' },
        { t: 'table', head: ['机制', '解决什么', '工作方式'], rows: [
          ['GOT', '访问外部全局变量', '表里存变量的绝对地址，代码用「GOT 基址 + 偏移」间接取'],
          ['PLT', '调用外部函数', '每个函数一个跳转桩，首次调用时由动态链接器填入真实地址'],
          ['懒绑定', '加快启动', '第一次调用才解析符号（`LD_BIND_NOW` 可关闭）'],
          ['GOT 相对寻址', '模块内部数据', '用 `lea` 计算 GOT 项地址，不产生绝对重定位']
        ] },
        { t: 'code', lang: 'asm', title: '一次对外部函数的调用长什么样', code: String.raw`call printf@PLT        # 先跳到 PLT 桩
# PLT 桩（简化）：
#   jmp *printf@GOTPCREL(%rip)   # 已解析则直接跳
#   push $index                  # 未解析：压入符号索引
#   jmp  .plt0                   # 交给动态链接器
# 动态链接器解析后把真实地址写回 GOT，下次就只剩一次间接跳转` },
        { t: 'p', html: '程序启动时，**动态链接器**（`ld-linux.so`）先于 main 运行：它加载依赖的 .so，做重定位，填 GOT。这就是为什么 `ldd a.out` 能列出运行所需的库，也是为什么删掉一个 .so 后程序会报 "error while loading shared libraries"。' },
        { t: 'note', kind: 'link', title: '与前后章节的关系', html: '链接决定了 `call` 的目标地址（第 2 章），也决定了程序加载时的内存布局（第 7 章）。而 ASLR 让共享库地址每次运行都不同，这正是缓冲区溢出攻击需要「猜地址」的原因（第 2 章末尾）。' }
      ]
    }
  ],
  terms: [
    { term: '链接器', en: 'linker', def: '把多个可重定位目标文件合并为可执行文件，完成符号解析与重定位。' },
    { term: 'ELF', en: 'Executable and Linkable Format', def: 'Linux 的目标文件/可执行文件/共享库格式，由若干节组成。' },
    { term: '符号表', en: 'symbol table', def: '.symtab 节，记录符号名、地址、大小与类型（全局/局部/未定义）。' },
    { term: '强符号 / 弱符号', en: 'strong / weak symbol', def: '函数与已初始化全局变量是强符号；未初始化全局变量或显式 weak 声明是弱符号。' },
    { term: '多重定义', en: 'multiple definition', def: '两个强符号同名时的链接错误。' },
    { term: '重定位', en: 'relocation', def: '合并节并分配地址后，按公式回填所有符号引用的过程。' },
    { term: 'PC 相对寻址', en: 'PC-relative', def: '以当前指令地址为基准计算偏移，使代码位置无关。' },
    { term: '静态库', en: 'static library (.a)', def: 'ar 打包的 .o 集合，链接时只抽取被引用的成员。' },
    { term: '共享库', en: 'shared library (.so)', def: '运行时映射的库，多进程共享同一份代码页。' },
    { term: 'PIC', en: 'position-independent code', def: '不依赖加载地址的代码，用 GOT 相对寻址访问数据与函数。' },
    { term: 'GOT', en: 'Global Offset Table', def: '全局偏移表，存放外部符号的绝对地址，供 PIC 间接访问。' },
    { term: 'PLT', en: 'Procedure Linkage Table', def: '过程链接表，每个外部函数一个跳转桩，支持懒绑定。' }
  ],
  takeaway: [
    '链接器只做两件事：符号解析与重定位。',
    '强符号冲突报错，弱符号静默取胜——后者更危险。',
    '.bss 不占文件空间，.data 占；.rel 节在链接后消失。',
    '静态库按需抽取，所以链接顺序「依赖者在前、被依赖者在后」。',
    '共享库靠 PIC + GOT/PLT 实现「代码一份、地址任意」。'
  ],
  quiz: [
    {
      q: '两个目标文件都定义了一个强符号 `int x = 1;`，链接结果如何？',
      opts: ['任选一个，正常链接', '报 multiple definition 错误', '自动合并为一个', '报 undefined reference'],
      a: 1,
      exp: '强符号不允许重复定义，链接器会报 multiple definition of `x`。这是好事：错误在构建期暴露，而不是运行时行为诡异。'
    },
    {
      q: '下列哪种情况链接器会选弱符号？',
      opts: ['只有一个强定义时', '只有一个弱定义、没有强定义时', '有两个强定义时', '从未被引用时'],
      a: 1,
      exp: '有强定义就选强定义（弱定义被忽略）；只有弱定义时才用弱符号，多个弱定义取第一个。'
    },
    {
      q: '为什么 `.bss` 节不占用可执行文件的空间？',
      opts: ['因为它被压缩了', '因为它的内容全是 0，只需记录大小，加载时映射零页', '因为它只存在于内存中，磁盘上不需要', '因为链接器会删除它'],
      a: 1,
      exp: '.bss 存放未初始化或初始化为 0 的全局变量，内容可推导。ELF 只记录它的大小和位置，程序加载时内核提供零页。'
    },
    {
      q: '重定位类型 R_X86_64_PC32 的计算公式是？',
      opts: ['S + A', 'S + A − P', 'P + A − S', 'S − A'],
      a: 1,
      exp: 'S 是符号地址，A 是加数，P 是补丁位置。PC 相对引用写入的是「目标地址与当前位置的差」，因此代码整体搬移后依然有效。'
    },
    {
      q: '`gcc -o prog main.o libvector.a` 与 `gcc -o prog libvector.a main.o` 的区别是？',
      opts: ['没有区别', '后者可能报 undefined reference，因为扫描库时还没有未定义符号', '前者会链接失败', '后者会包含整个库'],
      a: 1,
      exp: '链接器单遍从左到右扫描，只有遇到 .a 时已知的未定义符号才会触发抽取。库在前时未定义集合为空，什么都不抽取。'
    },
    {
      q: '共享库需要 PIC 的主要原因是？',
      opts: ['为了减小文件体积', '因为共享库的加载地址在编译期未知（受 ASLR 影响）', '为了提高运行速度', '为了支持静态链接'],
      a: 1,
      exp: '共享库被映射到哪个虚拟地址由加载器和 ASLR 决定，编译期无法写死绝对地址，必须用 GOT 相对寻址等位置无关方式。'
    }
  ]
});
