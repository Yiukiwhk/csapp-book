window.CHAPTERS = window.CHAPTERS || [];
window.CHAPTERS.push({
  id: 'ch01', num: 1,
  title: '数据的表示',
  subtitle: '比特、整数、补码与 IEEE 754 浮点',
  minutes: 50,
  tags: ['补码', '溢出', '浮点', 'IEEE754', '字节序', '移位'],
  lead: '计算机里没有「数」，只有比特。所谓整数、负数、小数，都是我们约定好的一套解释规则。这一章把这套规则拆开：先看清比特如何组成无符号数与补码，再看加减乘除在这套编码下会发生什么，最后进入浮点——那里藏着更多反直觉的角落。',
  objectives: [
    '用位权公式手算任意比特串的无符号值与补码值，并解释二者的差别',
    '判断整数运算何时溢出，说明 C 语言中有符号溢出的实际后果',
    '读懂 IEEE 754 单/双精度的三个字段，并解释为什么 `0.1 + 0.2 != 0.3`',
    '解释小端序、符号扩展、截断在真实程序里造成的 bug'
  ],
  demo: [
    {
      title: '同一串比特的两种读法',
      mount: function (el) {
        var bits = [0, 1, 0, 0, 0, 0, 0, 1];
        var W = [128, 64, 32, 16, 8, 4, 2, 1];
        el.innerHTML = '<p class="demo-desc">点击任意一位翻转它。同一串 8 位比特，按「无符号」和「补码」读出来的值可以差 256。</p>'
          + '<div class="bits" data-bits></div>'
          + '<div class="stat-grid">'
          + '<div class="stat"><div class="st-l">无符号 B2U</div><div class="st-v" data-u>0</div></div>'
          + '<div class="stat hl"><div class="st-l">补码 B2T</div><div class="st-v" data-t>0</div></div>'
          + '<div class="stat"><div class="st-l">十六进制</div><div class="st-v" data-h>0x00</div></div>'
          + '<div class="stat"><div class="st-l">最高位权值</div><div class="st-v">−128</div></div>'
          + '</div>'
          + '<div class="row" style="margin-top:11px">'
          + '<button class="btn" data-act="neg">取反加一（求相反数）</button>'
          + '<button class="btn" data-act="min">最小负数</button>'
          + '<button class="btn" data-act="max">最大正数</button>'
          + '<button class="btn" data-act="clr">清零</button>'
          + '</div><p class="demo-note" data-note></p>';

        var box = el.querySelector('[data-bits]');
        box.innerHTML = bits.map(function (b, i) {
          return '<div class="bit-col"><div class="bit-w">' + W[i] + '</div>'
            + '<button class="bit' + (b ? ' on' : '') + (i === 0 ? ' msb' : '') + '" data-i="' + i + '">' + b + '</button></div>';
        }).join('');

        function uval() { return bits.reduce(function (a, b, i) { return a + b * W[i]; }, 0); }
        function paint() {
          var u = uval();
          var t = u >= 128 ? u - 256 : u;
          var cells = box.querySelectorAll('.bit');
          for (var i = 0; i < 8; i++) {
            cells[i].textContent = bits[i];
            cells[i].classList.toggle('on', !!bits[i]);
          }
          el.querySelector('[data-u]').textContent = u;
          el.querySelector('[data-t]').textContent = t;
          el.querySelector('[data-h]').textContent = '0x' + u.toString(16).toUpperCase().padStart(2, '0');
          var note = '当前比特串 = ' + bits.join('') + '。';
          if (bits[0]) note += ' 最高位为 1：作为补码它是负数，值 = ' + u + ' − 256 = ' + t + '；作为无符号仍是 ' + u + '。';
          else note += ' 最高位为 0：补码与非负无符号数在这里取值相同，都是 ' + u + '。';
          el.querySelector('[data-note]').textContent = note;
        }
        function setU(u) {
          u = ((u % 256) + 256) % 256;
          for (var i = 0; i < 8; i++) bits[i] = (u >> (7 - i)) & 1;
          paint();
        }
        box.addEventListener('click', function (e) {
          var b = e.target.closest('.bit'); if (!b) return;
          var i = +b.getAttribute('data-i');
          bits[i] = bits[i] ? 0 : 1; paint();
        });
        el.addEventListener('click', function (e) {
          var b = e.target.closest('[data-act]'); if (!b) return;
          var a = b.getAttribute('data-act');
          if (a === 'neg') setU((~uval() + 1) & 255);
          if (a === 'min') setU(128);
          if (a === 'max') setU(127);
          if (a === 'clr') setU(0);
        });
        paint();
      }
    },
    {
      title: '拆解一个 float：字段、公式与真实值',
      mount: function (el) {
        var presets = [
          ['0x00000000', '0.0'], ['0x3F800000', '1.0'], ['0x3DCCCCCD', '0.1'],
          ['0x41C80000', '25.0'], ['0x7F7FFFFF', 'FLT_MAX'], ['0x00000001', '最小非规格化'],
          ['0x7F800000', '+∞'], ['0x7FC00000', 'NaN']
        ];
        el.innerHTML = '<p class="demo-desc">输入 8 位十六进制，看三组比特如何被翻译成一个实数。</p>'
          + '<div class="row"><label class="field">0x<input type="text" data-hex value="41C80000" size="9" maxlength="8"></label>'
          + presets.map(function (p) { return '<button class="btn sm" data-p="' + p[0] + '">' + p[1] + '</button>'; }).join('')
          + '</div>'
          + '<div class="fseg"><div class="s-sign" data-bs>0</div><div class="s-exp" data-be>00000000</div><div class="s-frac" data-bf></div></div>'
          + '<div class="fseg-labels"><span>符号 s (1)</span><span>阶码 e (8)</span><span>尾数 f (23)</span></div>'
          + '<div class="stat-grid">'
          + '<div class="stat"><div class="st-l">指数 E</div><div class="st-v" data-e>—</div></div>'
          + '<div class="stat"><div class="st-l">有效数字 M</div><div class="st-v" data-m>—</div></div>'
          + '<div class="stat hl"><div class="st-l">十进制值</div><div class="st-v" data-v>—</div></div>'
          + '<div class="stat"><div class="st-l">类别</div><div class="st-v" data-k style="font-size:12px">—</div></div>'
          + '</div>'
          + '<p class="demo-note" data-f></p>';

        var inp = el.querySelector('[data-hex]');
        function fmt(v) {
          if (!isFinite(v)) return v > 0 ? '+∞' : '−∞';
          if (isNaN(v)) return 'NaN';
          if (v === 0) return (1 / v === -Infinity) ? '−0.0' : '0.0';
          var a = Math.abs(v);
          if (a >= 1e-4 && a < 1e9) {
            var s = v.toPrecision(9).replace(/0+$/, '').replace(/\.$/, '');
            return s;
          }
          return v.toExponential(6);
        }
        function update() {
          var hex = (inp.value || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 8);
          var u = parseInt(hex || '0', 16) >>> 0;
          var dv = new DataView(new ArrayBuffer(4));
          dv.setUint32(0, u);
          var val = dv.getFloat32(0);
          var s = u >>> 31, e = (u >>> 23) & 0xff, f = u & 0x7fffff;
          el.querySelector('[data-bs]').textContent = s;
          el.querySelector('[data-be]').textContent = e.toString(2).padStart(8, '0');
          el.querySelector('[data-bf]').textContent = f.toString(2).padStart(23, '0');

          var E, M, kind, formula;
          if (e === 0) {
            if (f === 0) { E = '−126'; M = '0'; kind = '零'; formula = 's=0 且 e=f=0 → ±0.0'; }
            else { E = '−126'; M = (f / 8388608).toPrecision(6); kind = '非规格化'; formula = 'e=0, f≠0 → (−1)^s × 0.f × 2^−126（没有隐含的 1）'; }
          } else if (e === 255) {
            if (f === 0) { E = '—'; M = '—'; kind = '无穷'; formula = 'e=255, f=0 → ±∞'; }
            else { E = '—'; M = '—'; kind = 'NaN'; formula = 'e=255, f≠0 → NaN'; }
          } else {
            E = String(e - 127); M = (1 + f / 8388608).toPrecision(9).replace(/0+$/, '').replace(/\.$/, '');
            kind = '规格化';
            formula = '(−1)^' + s + ' × ' + M + ' × 2^' + E;
          }
          el.querySelector('[data-e]').textContent = E;
          el.querySelector('[data-m]').textContent = M;
          el.querySelector('[data-v]').textContent = fmt(val);
          el.querySelector('[data-k]').textContent = kind;
          el.querySelector('[data-f]').textContent = formula + '　（e = ' + e + ' = 0x' + e.toString(16).toUpperCase() + '）';
        }
        inp.addEventListener('input', update);
        el.addEventListener('click', function (e) {
          var b = e.target.closest('[data-p]'); if (!b) return;
          inp.value = b.getAttribute('data-p').slice(2); update();
        });
        update();
      }
    }
  ],
  sections: [
    {
      id: 'bits', title: '比特、字节与进制',
      blocks: [
        { t: 'p', html: '计算机用**比特**（bit，0 或 1）存储一切。8 个比特组成一个**字节**（byte），字节是内存寻址的最小单位——你不能单独取回第 3 个比特，只能取回包含它的那个字节。机器字长（word size）指指针的宽度，64 位机器上指针是 8 字节，这也决定了虚拟地址空间的规模。' },
        { t: 'p', html: '书写时我们几乎不用二进制，而用**十六进制**：一位十六进制正好对应 4 个比特，所以 1 字节 = 2 位十六进制。这个对应关系让「比特串 ↔ 十六进制」可以心算完成，`0x41C80000` 一眼就能展开成 32 个比特。' },
        { t: 'table', head: ['十六进制', '二进制', '十进制', '常见含义'], rows: [
          ['0x00', '0000 0000', '0', '零 / NULL 字节'],
          ['0x20', '0010 0000', '32', '空格字符'],
          ['0x41', '0100 0001', '65', '字符 A'],
          ['0x7F', '0111 1111', '127', '有符号 char 的最大值'],
          ['0x80', '1000 0000', '128', '作为有符号 char 是 −128'],
          ['0xFF', '1111 1111', '255', '作为有符号 char 是 −1']
        ], caption: '最后两行是全章的主线：同样的比特，符号不同，含义就不同。' },
        { t: 'p', html: '另一个容易忽略的约定是**字节序**。一个字（比如 4 字节的 int）在内存里从低地址到高地址怎么排？x86-64 采用**小端序**（little endian）：最低有效字节放在最低地址。所以 `0x01234567` 在内存中依次是 `67 45 23 01`。' },
        { t: 'code', lang: 'c', title: '字节序会把「按字节看」的程序坑掉', code: String.raw`int x = 0x01234567;
unsigned char *p = (unsigned char *)&x;
printf("%02x\n", p[0]);   // 小端机器打印 67，大端机器打印 01

// 网络字节序固定为大端，所以套接字编程里必须 htonl / ntohl
uint32_t n = htonl(0x01234567);` },
        { t: 'note', kind: 'tip', title: '心算技巧', html: '把十六进制按 4 位一组转二进制，不需要经过十进制。反过来，二进制从右往左 4 位一断，直接查表换成十六进制。这个技能在拆解浮点、页表项、指令编码时会一直用到。' },
        { t: 'note', kind: 'link', title: '往下走', html: '这一节只讲「比特怎么排」。第 4 章你会看到同一个视角被用到缓存上：一个 64 位地址被切成 tag / set / offset 三段；第 7 章又把它切成 VPN / VPO 去查页表。位切分是全书的通用语言。' }
      ]
    },
    {
      id: 'twos-complement', title: '无符号数与补码',
      blocks: [
        { t: 'p', html: '**无符号**（unsigned）的解释最自然：第 i 位（从 0 开始）的权值是 2^i，全部相加即得数值。w 位的无符号数范围是 0 ~ 2^w − 1。' },
        { t: 'p', html: '**补码**（two\'s complement）只改一个约定：最高位的权值取负。于是 w 位补码的范围是 −2^(w−1) ~ 2^(w−1) − 1。这个不对称（负数比正数多一个）不是缺陷，而是「零只有一个」的必然结果。' },
        { t: 'fig', svg: '<svg viewBox="0 0 660 190" width="660" role="img" aria-label="四位补码的位权">'
          + '<text x="20" y="22" font-size="12" fill="#4a5058">4 位补码：最高位权值是 −8，其余位仍是正权值</text>'
          + [[0, '1', '−8', '#7a3b12'], [110, '0', '4', '#1f4e79'], [220, '1', '2', '#1f4e79'], [330, '1', '1', '#1f4e79']].map(function (b) {
            return '<g><text x="' + (b[0] + 36) + '" y="58" font-size="11" fill="#8b8477" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">权 ' + b[2] + '</text>'
              + '<rect x="' + b[0] + '" y="68" width="72" height="52" rx="7" fill="' + (b[3] === '#7a3b12' ? '#fbf1e8' : '#f2f6fa') + '" stroke="' + b[3] + '"/>'
              + '<text x="' + (b[0] + 36) + '" y="102" font-size="22" fill="' + b[3] + '" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">' + b[1] + '</text></g>';
          }).join('')
          + '<text x="440" y="92" font-size="13" fill="#4a5058">1011₂ =</text>'
          + '<text x="440" y="118" font-size="13" fill="#1b1e23">−8 + 0 + 2 + 1 = −5</text>'
          + '<line x1="20" y1="142" x2="640" y2="142" stroke="#e3e0d6"/>'
          + '<text x="20" y="166" font-size="11.5" fill="#79818c">同一串比特按无符号读：8 + 0 + 2 + 1 = 11　　→　相差正好是 2⁴ = 16</text>'
          + '</svg>', caption: '补码的核心恒等式：B2T(x) = B2U(x) − x₃₁·2³¹，即「最高位为 1 时减去 2^w」。' },
        { t: 'note', kind: 'key', title: '三条必须背下来的结论', html: '① w 位补码范围 −2^(w−1) ~ 2^(w−1)−1；② 最高位为 1 时，值 = 无符号值 − 2^w；③ `−x` 的补码等于 `~x + 1`（按位取反再加一），这也解释了为什么 0x80000000 取相反数还是它自己。' },
        { t: 'demo', i: 0 },
        { t: 'p', html: '注意上图的 −5：`1011` 的取反是 `0100`，加一得 `0101` 即 5。所以「取反加一」确实能得到相反数——这条规则在硬件里就是一行加法器，比「符号位加绝对值」的表示法省事得多，这正是补码统治至今的原因。' }
      ]
    },
    {
      id: 'convert', title: '转换、扩展与截断',
      blocks: [
        { t: 'p', html: 'C 语言里，有符号与无符号之间的转换**不改变任何比特**，只改变解释方式。所以 `(unsigned)-1` 一定等于 `UINT_MAX`，而不是「报错」或「取绝对值」。' },
        { t: 'p', html: '把一个较小的整数放进更宽的容器时，需要**扩展**。无符号数用零扩展（高位补 0）；补码用**符号扩展**（高位复制符号位）。两者对负数结果完全不同：把 `0xFF`（即 −1）扩展到 32 位，零扩展得到 255，符号扩展才得到 −1。' },
        { t: 'p', html: '反过来，从宽变窄是**截断**：直接丢弃高位。`(short)0x12345678` 得 `0x5678`，值可能是负数——这在把 `size_t` 传给 `int` 参数时经常出问题。' },
        { t: 'code', lang: 'c', title: '三个静默的错误', code: String.raw`// 1. 无符号比较：-1 被转换成巨大的无符号数
int i = -1;
if (i < sizeof(int)) printf("yes\n");   // 不一定打印！sizeof 是 size_t（无符号）

// 2. 符号扩展 vs 零扩展
char c = -1;                 // 0xFF
unsigned int a = c;          // 0xFFFFFFFF（先符号扩展再解释）
unsigned int b = (unsigned char)c;  // 0x000000FF

// 3. 截断
int big = 70000;
short s = (short)big;        // 70000 mod 65536 = 4464` },
        { t: 'table', head: ['操作', '规则', '示例（8 位 → 16 位）'], rows: [
          ['零扩展', '高位补 0', '0x80 (128) → 0x0080 (128)'],
          ['符号扩展', '高位复制符号位', '0x80 (−128) → 0xFF80 (−128)'],
          ['截断', '丢弃高位', '0x1234 → 0x34 (52)']
        ] },
        { t: 'note', kind: 'warn', title: 'C 的隐式转换规则', html: '当有符号与无符号混用同一个运算符时，C 会把有符号数**隐式转换成无符号数**再运算。所以 `-1 < 0u` 的结果是假。这类 bug 在循环 `for (unsigned i = n - 1; i >= 0; i--)` 里会变成死循环。' }
      ]
    },
    {
      id: 'arith', title: '整数运算与溢出',
      blocks: [
        { t: 'p', html: '补码有一个漂亮的性质：**加法电路不需要区分有无符号**。同一组全加器，把结果按无符号读就是模 2^w 的无符号加法，按补码读就是补码加法。硬件只负责产生比特和四个标志位（CF、ZF、SF、OF），解释权交给软件。' },
        { t: 'table', head: ['运算', '数学行为', '溢出条件'], rows: [
          ['无符号加法', '模 2^w，结果回绕', '结果 < 任一操作数（进位 CF=1）'],
          ['补码加法', '模 2^w，正溢出或负溢出', '两正得负，或两负得正'],
          ['补码取负', '−x = ~x + 1', '仅当 x = −2^(w−1) 时溢出'],
          ['无符号乘法', '取低 w 位', '总是「溢出」，只保留低位'],
          ['补码乘法', '取低 w 位（imul）', '需要 2w 位时才用 imulq 的单操作数形式'],
          ['乘以 2^k', '左移 k 位', '与加法相同的溢出规则'],
          ['除以 2^k（无符号）', '逻辑右移', '向零取整'],
          ['除以 2^k（有符号）', '算术右移 + 偏置', 'C 要求向零取整，需先加 (1<<k)−1']
        ] },
        { t: 'code', lang: 'c', title: '有符号除法的偏置技巧', code: String.raw`// C 的除法向零取整，但算术右移是向下取整
// -7 / 2 应该得 -3，而 -7 >> 1 得 -4
// 编译器生成的序列：
//   (x < 0 ? x + (1<<k) - 1 : x) >> k
int div8(int x) { return x / 8; }
// gcc -O2 生成:
//   leal    7(%rdi), %eax
//   testl   %edi, %edi
//   cmovs   %eax, %edi
//   sarl    $3, %edi
//   movl    %edi, %eax` },
        { t: 'note', kind: 'warn', title: '有符号溢出是未定义行为', html: 'C 标准规定有符号整数溢出为 undefined behavior（UB），编译器可以假设它从未发生，从而删掉你的溢出检查。无符号溢出则是明确定义的「模 2^w」。写安全代码时用无符号做回绕运算，或使用编译器内建的 `__builtin_add_overflow`。' },
        { t: 'p', html: '一个经典例子：`if (x + 1 > x)` 这种「检查溢出」的写法在开启优化时可能被直接优化为 `true`——因为编译器假定 `x+1` 不会溢出。' }
      ]
    },
    {
      id: 'shift', title: '移位与位运算的实用技巧',
      blocks: [
        { t: 'p', html: '移位分三种：左移 `<<`、逻辑右移 `>>`（高位补 0，用于无符号）、算术右移 `>>`（高位复制符号位，用于有符号）。同一个运算符在 C 里对无符号数做逻辑右移、对有符号数做算术右移（实现定义，但所有主流编译器如此）。' },
        { t: 'p', html: 'x86 还有一个必须记住的细节：**移位量会对字长取模**。64 位机器上 `x << 64` 不会得到 0，而是移位量被掩码成 0，结果等于 `x`；`x << 65` 等价于 `x << 1`。这个规则由硬件决定，不是编译器的选择。' },
        { t: 'code', lang: 'c', title: '位运算的常见用法', code: String.raw`x & (x - 1)      // 清除最低位的 1；可用于判断是否为 2 的幂
x & (-x)         // 取出最低位的 1（lowbit）
x | (1 << k)     // 置位第 k 位
x & ~(1 << k)    // 清除第 k 位
x ^ (1 << k)     // 翻转第 k 位
(x >> k) & 1     // 读取第 k 位
(x << 3) | (x >> 61)  // 64 位循环左移 3 位
!!x              // 归一化为 0/1，等价于 x != 0` },
        { t: 'note', kind: 'tip', title: '别急着「优化」', html: '现代编译器对 `x * 8` 和 `x << 3` 生成完全相同的指令，可读性优先。真正需要位运算的场合是：位图（bitset）、哈希、编码解码、以及读懂编译器的输出。' }
      ]
    },
    {
      id: 'float', title: 'IEEE 754 浮点',
      blocks: [
        { t: 'p', html: '浮点数用**科学计数法的二进制版本**表示：把数写成 ±1.M × 2^E。IEEE 754 单精度用 32 位，分成三段：1 位符号 s、8 位阶码 e、23 位尾数 f。为了让阶码能表示负指数，存储时加一个**偏置**（bias）：单精度 127，双精度 1023。' },
        { t: 'fig', svg: '<svg viewBox="0 0 660 132" width="660" role="img" aria-label="IEEE 754 单精度字段布局">'
          + '<text x="10" y="18" font-size="11" fill="#79818c" font-family="ui-monospace,Consolas,monospace">bit 31</text>'
          + '<text x="600" y="18" font-size="11" fill="#79818c" font-family="ui-monospace,Consolas,monospace">bit 0</text>'
          + '<rect x="10" y="26" width="38" height="38" rx="5" fill="#7a3b12"/><text x="29" y="51" font-size="13" fill="#fff" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">s</text>'
          + '<rect x="52" y="26" width="128" height="38" rx="5" fill="#1f4e79"/><text x="116" y="51" font-size="13" fill="#fff" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">e (8 位)</text>'
          + '<rect x="184" y="26" width="330" height="38" rx="5" fill="#2f7d63"/><text x="349" y="51" font-size="13" fill="#fff" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">f (23 位)</text>'
          + '<text x="10" y="86" font-size="11.5" fill="#4a5058">符号位：0 正 1 负</text>'
          + '<text x="52" y="86" font-size="11.5" fill="#4a5058">阶码：实际指数 E = e − 127</text>'
          + '<text x="184" y="86" font-size="11.5" fill="#4a5058">尾数：隐含一个前导 1，值 = 1.f</text>'
          + '<line x1="10" y1="98" x2="514" y2="98" stroke="#e3e0d6"/>'
          + '<text x="10" y="118" font-size="11.5" fill="#2c2f36">值 = (−1)^s × (1 + f/2²³) × 2^(e−127)</text>'
          + '</svg>', caption: '双精度是 1 + 11 + 52 = 64 位，偏置 1023。阶码位宽决定了范围，尾数位宽决定了精度。' },
        { t: 'table', head: ['阶码 e', '尾数 f', '类别', '含义'], rows: [
          ['0', '0', '零', '±0.0（有 +0 和 −0）'],
          ['0', '≠0', '非规格化数', '值 = (−1)^s × 0.f × 2^(−126)，用来平滑地逼近 0'],
          ['1 ~ 254', '任意', '规格化数', '值 = (−1)^s × 1.f × 2^(e−127)'],
          ['255', '0', '无穷', '±∞，溢出或除以零的结果'],
          ['255', '≠0', 'NaN', '非数，例如 0/0、∞−∞']
        ] },
        { t: 'p', html: '注意「非规格化数」的作用：如果最小规格化数是 2^−126，那么在它和 0 之间会有一段突变。非规格化数把这段空隙填满，让下溢（underflow）变成渐进的。代价是有效位数逐渐减少。' },
        { t: 'demo', i: 1 },
        { t: 'p', html: '**舍入**默认使用「向偶数舍入」（round-to-nearest, ties-to-even）。它比「四舍五入」更公平：在大量累加时不会系统性地偏大。但舍入本身不可消除——0.1 在二进制里是无限循环小数，存进 float 就已经不是 0.1 了。' },
        { t: 'code', lang: 'c', title: '经典反直觉', code: String.raw`0.1 + 0.2 == 0.3          // false
1e20 + (-1e20) + 1        // 1.0，结合律不成立
(int)(float)16777217      // 16777216：float 只有 24 位有效位
float f = 1e38f * 10;     // +inf，不报错
double d = 0.0 / 0.0;     // NaN
if (d == d) { }           // NaN 不等于自己，必须用 isnan()

// 正确比较浮点
fabs(a - b) < 1e-9        // 绝对误差
fabs(a - b) < 1e-9 * fabs(b)  // 相对误差` },
        { t: 'note', kind: 'warn', title: '三件事不要做', html: '① 不要用 `==` 比较浮点；② 不要在需要精确金额的场景用二进制浮点（用整数分或十进制库）；③ 不要假设浮点加法满足结合律——`(a+b)+c` 与 `a+(b+c)` 可能不同。' }
      ]
    },
    {
      id: 'int-float', title: '整数与浮点之间的转换',
      blocks: [
        { t: 'p', html: '`int → float` 和 `float → int` 看起来是小事，实际上每次转换都可能损失信息，而且损失方式不同。' },
        { t: 'table', head: ['转换', '行为', '陷阱'], rows: [
          ['int → double', '精确（double 有 53 位有效位）', 'int 最多 32 位，总能装下'],
          ['int → float', '可能舍入', '超过 2²⁴ 的整数会丢低位'],
          ['float/double → int', '向零截断', '超出范围时行为未定义（x86 上得 0x80000000）'],
          ['unsigned → float', '可能舍入', '大无符号数转 float 常被误认为精确']
        ] },
        { t: 'code', lang: 'c', title: '一段能说明问题的代码', code: String.raw`int x = 16777217;          // 2^24 + 1
float f = (float)x;        // 16777216.0f，低位被舍掉
printf("%d\n", (int)f);    // 16777216

double d = 1e20;
int y = (int)d;            // 未定义，实际得到 INT_MIN

// 安全的做法
if (d >= INT_MIN && d <= INT_MAX) y = (int)d;` },
        { t: 'note', kind: 'link', title: '为什么这一章放在最前面', html: '第 2 章的每条指令都在操作这些编码：`cmp` 设置标志位靠的是补码减法，`lea` 做的是地址算术，`sar` 与 `shr` 的区别就是符号性。第 3 章的 ALU、第 7 章的地址翻译，处理的仍然是同一批比特。**先掌握编码，后面每个层次都只是换了个舞台。**' }
      ]
    }
  ],
  terms: [
    { term: '比特 / 字节 / 字', en: 'bit / byte / word', def: '比特是 0 或 1；8 比特为 1 字节，是寻址最小单位；字长指指针宽度，决定地址空间大小。' },
    { term: '补码', en: "two's complement", def: '最高位权值取负的整数编码，w 位范围为 −2^(w−1) ~ 2^(w−1)−1，零只有一种表示。' },
    { term: '无符号数', en: 'unsigned', def: '所有位权值为正，范围 0 ~ 2^w−1，运算按模 2^w 回绕。' },
    { term: '符号扩展', en: 'sign extension', def: '把补码扩展到更宽类型时复制符号位，保持数值不变。' },
    { term: '截断', en: 'truncation', def: '丢弃高位把数放进更窄类型，等价于对 2^w 取模后再解释。' },
    { term: '溢出', en: 'overflow', def: '结果超出可表示范围。无符号溢出回绕（有定义），有符号溢出在 C 中是未定义行为。' },
    { term: '小端序', en: 'little endian', def: '最低有效字节存于最低地址，x86-64 与多数 ARM 采用；网络字节序是大端。' },
    { term: '规格化数', en: 'normalized number', def: '阶码非 0 非全 1 的浮点数，尾数隐含前导 1，值 = 1.f × 2^(e−bias)。' },
    { term: '非规格化数', en: 'denormalized number', def: '阶码为 0 且尾数非 0，没有隐含 1，用于表示极接近 0 的数，实现渐进下溢。' },
    { term: '向偶数舍入', en: 'round-to-even', def: '恰好在中点时舍入到末位为偶数的方向，避免统计性偏差，是 IEEE 754 默认模式。' },
    { term: 'NaN', en: 'Not a Number', def: '阶码全 1 且尾数非 0 的浮点值，任何比较（含与自身）都为假，需用 isnan 判断。' },
    { term: '未定义行为', en: 'undefined behavior', def: 'C 标准不规定结果的操作（如有符号溢出），编译器可假设其不发生并据此优化。' }
  ],
  takeaway: [
    '比特本身没有含义，含义来自编码约定；无符号与补码的区别只在最高位的权值。',
    '补码的取反加一让加法器统一，也让 −2^(w−1) 成为唯一的「自反」值。',
    '无符号与有符号混算是 C 里最阴险的 bug 来源，比较和循环边界尤其危险。',
    '浮点是「值 + 精度」的组合：字段位宽决定范围与精度，舍入误差不可消除。',
    '0.1 + 0.2 != 0.3 不是 bug，而是二进制无法精确表示 1/10 的必然结果。'
  ],
  quiz: [
    {
      q: '16 位补码能表示的整数范围是？',
      opts: ['0 ~ 65535', '−32768 ~ 32767', '−32767 ~ 32767', '−65535 ~ 65535'],
      a: 1,
      exp: 'w 位补码范围是 −2^(w−1) ~ 2^(w−1)−1。w=16 时为 −32768 ~ 32767。负数比正数多一个，因为 0 占用了非负那一半的一个位置。'
    },
    {
      q: '设 `int x = 0x80000000;`，x 的值是？',
      opts: ['2147483648', '−2147483648', '0', '未定义'],
      a: 1,
      exp: '最高位为 1，值 = 无符号值(2147483648) − 2³² = −2147483648。它正是 INT_MIN，也是唯一取相反数后仍是自己的 int。'
    },
    {
      q: '关于 `0x41C80000` 作为 float，下列哪项正确？',
      opts: ['它是 25.0，因为阶码 0x83=131，指数为 4，尾数 1.5625', '它是 110.0', '它是非规格化数', '它是 NaN'],
      a: 0,
      exp: 's=0，e=0x83=131 → E=4，f=0x480000/2²³=0.5625 → M=1.5625，值 = 1.5625 × 16 = 25.0。可以用本章的演示逐位核对。'
    },
    {
      q: '表达式 `(int)(float)16777217` 的结果是？',
      opts: ['16777217', '16777216', '−16777217', '未定义'],
      a: 1,
      exp: 'float 尾数 23 位，加隐含 1 共 24 位有效位，能精确表示的最大连续整数是 2²⁴=16777216。16777217 会被舍入到 16777216，再转回 int 就少了 1。'
    },
    {
      q: 'C 语言中 `-1 < 0u` 的结果是？',
      opts: ['真', '假', '未定义', '取决于编译器'],
      a: 1,
      exp: '有符号与无符号混算时，-1 被转换成无符号数（0xFFFFFFFF，即 UINT_MAX），于是比较变成 UINT_MAX < 0，结果为假。'
    },
    {
      q: '为什么补码中「取反加一」能得到相反数？',
      opts: ['因为最高位权值为负，取反后各位权值之和恰好与 2^w 相差 1', '因为 CPU 规定如此', '因为符号位被翻转了', '因为补码没有 +0 和 −0 之分'],
      a: 0,
      exp: '对 w 位比特串 x 有 x + ~x = 2^w − 1（每位相加都是 1）。因此 ~x + 1 = 2^w − x，按模 2^w 解释正好是 −x。'
    }
  ]
});
