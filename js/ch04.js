window.CHAPTERS = window.CHAPTERS || [];
window.CHAPTERS.push({
  id: 'ch04', num: 4,
  title: '存储器层次',
  subtitle: '缓存、局部性与程序性能',
  minutes: 55,
  tags: ['SRAM', 'DRAM', '缓存', 'AMAT', '局部性', '组相联'],
  lead: '寄存器和内存之间差了上百倍的速度，硬件用一个金字塔把差距藏起来：越靠近 CPU 越快越小越贵。理解这个金字塔的关键只有两个词——**局部性**和**缓存命中**。这一章会给你一个可以亲手调参数的缓存模拟器，让「为什么按行遍历比按列快」变成看得见的命中率。',
  objectives: [
    '比较 SRAM、DRAM、SSD、磁盘的容量/速度/成本权衡',
    '把地址拆成 tag、set、offset 三段并判断命中或缺失',
    '计算 AMAT，解释命中率、缺失代价对性能的影响',
    '用局部性原理改写循环，说明分块（blocking）为什么有效'
  ],
  demo: [
    {
      title: '缓存模拟器：改参数，看命中率',
      mount: function (el) {
        var PRESETS = {
          seq: '0x00 0x04 0x08 0x0c 0x10 0x14 0x18 0x1c 0x20 0x24 0x28 0x2c 0x30 0x34 0x38 0x3c',
          block: '0x00 0x04 0x08 0x0c 0x00 0x04 0x08 0x0c 0x00 0x04 0x08 0x0c',
          conflict: '0x00 0x400 0x00 0x400 0x00 0x400',
          stride: '0x00 0x40 0x80 0xc0 0x100 0x140 0x180 0x1c0'
        };
        el.innerHTML = '<p class="demo-desc">地址 → 拆成 tag / set / offset → 查组内每一路。改 S、E、B，看看命中率怎么变。</p>'
          + '<div class="row">'
          + '<label class="field">组数 S<select data-s><option>1</option><option selected>2</option><option>4</option><option>8</option></select></label>'
          + '<label class="field">路数 E<select data-e><option selected>1</option><option>2</option><option>4</option></select></label>'
          + '<label class="field">块大小 B<select data-b><option>4</option><option selected>8</option><option>16</option><option>32</option></select></label>'
          + '</div>'
          + '<div class="row" style="margin-top:8px"><label class="field" style="flex:1">地址序列<input type="text" data-addrs style="flex:1;min-width:200px" value="' + PRESETS.seq + '"></label></div>'
          + '<div class="row" style="margin-top:8px"><button class="btn primary" data-act="run">运行</button>'
          + '<button class="btn sm" data-pre="seq">顺序扫描</button>'
          + '<button class="btn sm" data-pre="block">块内复用</button>'
          + '<button class="btn sm" data-pre="conflict">冲突抖动</button>'
          + '<button class="btn sm" data-pre="stride">大步长</button></div>'
          + '<div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:13px">'
          + '<div style="flex:1 1 300px;min-width:250px"><div class="stat-grid" style="grid-template-columns:repeat(4,1fr);margin:0">'
          + '<div class="stat"><div class="st-l">访问</div><div class="st-v" data-tot>0</div></div>'
          + '<div class="stat"><div class="st-l">命中</div><div class="st-v" data-hit>0</div></div>'
          + '<div class="stat hl"><div class="st-l">命中率</div><div class="st-v" data-rate>—</div></div>'
          + '<div class="stat"><div class="st-l">AMAT</div><div class="st-v" data-amat>—</div></div></div>'
          + '<div style="margin-top:10px" data-trace></div></div>'
          + '<div style="flex:1 1 200px;min-width:180px"><div class="dim" style="font-size:11px;margin-bottom:5px">缓存内容（每行是一个组）</div>'
          + '<div class="cache-viz" data-cache></div></div></div>'
          + '<p class="demo-note" data-msg></p>';

        function run() {
          var S = +el.querySelector('[data-s]').value;
          var E = +el.querySelector('[data-e]').value;
          var B = +el.querySelector('[data-b]').value;
          var bs = Math.log2(B) | 0, ss = Math.log2(S) | 0;
          var list = (el.querySelector('[data-addrs]').value || '').split(/[,\s]+/).filter(Boolean).map(function (s) {
            return parseInt(s, 16);
          }).filter(function (v) { return !isNaN(v); }).slice(0, 40);

          var cache = [];
          for (var i = 0; i < S; i++) cache.push([]);   // 每组的线路 {tag, age}
          var clock = 0, hits = 0, rows = '';

          list.forEach(function (addr) {
            clock++;
            var block = Math.floor(addr / B);
            var set = block % S;
            var tag = Math.floor(block / S);
            var off = addr % B;
            var ways = cache[set], found = null;
            for (var k = 0; k < ways.length; k++) if (ways[k].tag === tag) found = ways[k];
            var res;
            if (found) { hits++; found.age = clock; res = 'hit'; }
            else {
              res = 'miss';
              if (ways.length < E) ways.push({ tag: tag, age: clock });
              else {
                var lru = 0;
                for (var k2 = 1; k2 < ways.length; k2++) if (ways[k2].age < ways[lru].age) lru = k2;
                ways[lru] = { tag: tag, age: clock };
              }
            }
            rows += '<tr><td>' + '0x' + addr.toString(16) + '</td><td>' + tag + '</td><td>' + set + '</td><td>' + off + '</td>'
              + '<td style="color:' + (res === 'hit' ? '#1f6b50' : '#a2382a') + '">' + res + '</td></tr>';
          });

          var tot = list.length, rate = tot ? hits / tot : 0;
          var amat = (1 + (1 - rate) * 100).toFixed(1);
          el.querySelector('[data-tot]').textContent = tot;
          el.querySelector('[data-hit]').textContent = hits;
          el.querySelector('[data-rate]').textContent = (rate * 100).toFixed(1) + '%';
          el.querySelector('[data-amat]').textContent = amat + ' 周期';
          el.querySelector('[data-trace]').innerHTML = '<div style="max-height:196px;overflow:auto"><table style="font-size:11.5px">'
            + '<thead><tr><th>地址</th><th>tag</th><th>组</th><th>偏移</th><th>结果</th></tr></thead><tbody>' + rows + '</tbody></table></div>';

          var viz = '';
          for (var s = 0; s < S; s++) {
            viz += '<div class="cset"><span class="csl">组 ' + s + '</span>';
            for (var w = 0; w < E; w++) {
              var line = cache[s][w];
              viz += '<div class="cline' + (line ? ' filled' : '') + '">' + (line ? 'T' + line.tag : '—') + '</div>';
            }
            viz += '</div>';
          }
          el.querySelector('[data-cache]').innerHTML = viz;
          el.querySelector('[data-msg]').textContent = '每个地址被切成 ' + (32 - bs - ss) + ' 位 tag + ' + ss + ' 位组索引 + ' + bs
            + ' 位块偏移。假设命中 1 周期、缺失代价 100 周期，AMAT = 1 + 缺失率 × 100 = ' + amat + ' 周期。'
            + (rate === 1 ? ' 全部命中——这组地址的复用正好落在缓存里。' : '');
        }

        el.addEventListener('click', function (e) {
          var b = e.target.closest('[data-act]');
          if (b) { run(); return; }
          var p = e.target.closest('[data-pre]');
          if (p) {
            el.querySelector('[data-addrs]').value = PRESETS[p.getAttribute('data-pre')];
            run();
          }
        });
        ['[data-s]', '[data-e]', '[data-b]'].forEach(function (s) {
          el.querySelector(s).addEventListener('change', run);
        });
        run();
      }
    }
  ],
  sections: [
    {
      id: 'tech', title: '存储技术：速度、容量与成本的三角',
      blocks: [
        { t: 'p', html: '没有一种存储器同时做到「快、大、便宜」。SRAM 每比特要 6 个晶体管，快但贵；DRAM 每比特只要 1 个晶体管加 1 个电容，便宜但慢，而且需要定期刷新；磁盘容量大、便宜，但寻道是毫秒级；SSD 介于两者之间，没有机械部件，随机读写在微秒级。' },
        { t: 'table', head: ['层次', '典型容量', '访问延迟', '实现'], rows: [
          ['寄存器', '几百字节', '< 1 周期', '触发器'],
          ['L1 缓存', '32–64 KB', '4–5 周期', 'SRAM，每核私有'],
          ['L2 缓存', '256 KB–2 MB', '10–20 周期', 'SRAM，每核私有'],
          ['L3 缓存', '8–64 MB', '30–60 周期', 'SRAM，多核共享'],
          ['主存', '8–512 GB', '~200 周期', 'DRAM'],
          ['SSD', '256 GB–8 TB', '50–150 μs', 'NAND 闪存'],
          ['磁盘', '1–20 TB', '5–15 ms', '机械磁头']
        ], caption: '从 L1 到主存差约 50 倍，到磁盘差约 10 万倍——这些数字决定了什么样的代码「快」。' },
        { t: 'fig', svg: '<svg viewBox="0 0 660 244" width="660" role="img" aria-label="存储器金字塔">'
          + [[110, 22, '寄存器', '最快 / 最小 / 最贵'], [88, 58, 'L1 / L2 / L3 缓存', 'SRAM'], [66, 94, '主存 DRAM', '每比特 1 管 1 电容'], [44, 130, 'SSD / 磁盘', '非易失，容量大'], [22, 166, '远程存储（网络）', '延迟再高一个数量级']].map(function (b) {
            var w = 460 - (b[0] - 22) * 2;
            return '<g><rect x="' + (330 - w / 2) + '" y="' + b[1] + '" width="' + w + '" height="30" rx="5" fill="#eaf1f8" stroke="#c2d6e8"/>'
              + '<text x="330" y="' + (b[1] + 20) + '" font-size="12" fill="#1f4e79" text-anchor="middle">' + b[2] + '</text></g>';
          }).join('')
          + '<line x1="80" y1="34" x2="80" y2="196" stroke="#b8553f" stroke-width="1.3" marker-end="url(#a4)"/>'
          + '<text x="30" y="60" font-size="10.5" fill="#a2382a" transform="rotate(90 30 60)">越来越慢</text>'
          + '<defs><marker id="a4" markerWidth="7" markerHeight="7" refX="3.5" refY="6" orient="auto"><path d="M0 0 L7 0 L3.5 7 z" fill="#b8553f"/></marker></defs>'
          + '<text x="586" y="52" font-size="10.5" fill="#79818c">每字节</text><text x="586" y="66" font-size="10.5" fill="#79818c">成本递减</text>'
          + '<text x="14" y="230" font-size="11" fill="#79818c">上层是下层的「缓存」：每一层都试图用更快的介质，掩盖下一层的延迟。</text>'
          + '</svg>' },
        { t: 'note', kind: 'key', title: '层次的本质', html: '每一层都是下一层的缓存。CPU 访问 L1 时，如果未命中就去 L2；L2 未命中就去主存；主存未命中（缺页）就去磁盘。**同一套「缓存 + 局部性」逻辑被重复使用了四遍**，这也是第 7 章虚拟内存能成立的原因。' }
      ]
    },
    {
      id: 'locality', title: '局部性：程序性能的真正来源',
      blocks: [
        { t: 'p', html: '程序访问内存不是随机的。**时间局部性**：刚被访问的数据很可能马上再被访问（循环变量、累加器）。**空间局部性**：地址相邻的数据很可能被一起访问（数组、指令流）。缓存之所以有效，全靠这两条经验规律。' },
        { t: 'code', lang: 'c', title: '同样的加法，差 10 倍', code: String.raw`#define N 4096
int a[N][N];

// 行优先：空间局部性好，几乎每次都在同一行内连续命中
for (i = 0; i < N; i++)
    for (j = 0; j < N; j++)
        sum += a[i][j];

// 列优先：每访问一个元素就跳 N*4 = 16KB，缓存行全被浪费
for (j = 0; j < N; j++)
    for (i = 0; i < N; i++)
        sum += a[i][j];` },
        { t: 'p', html: 'C 的二维数组按行存放（row-major）。`a[i][j]` 的地址是 `base + (i*N + j)*4`。行优先遍历时，取一个元素会把它所在的整个缓存行（通常 64 字节 = 16 个 int）都载入，接下来 15 次访问全部命中。列优先时，每次访问都跨 16 KB，同一缓存行里剩下的 15 个元素再也不会被用到——**空间局部性被浪费掉了**。' },
        { t: 'note', kind: 'tip', title: '如何判断局部性好坏', html: '看**步长**（stride）：步长为 1 最好，步长等于缓存行大小（64 字节）最差；再看**工作集大小**（working set）：如果工作集远大于缓存，时间局部性就失效了。' }
      ]
    },
    {
      id: 'cache', title: '缓存的结构：地址如何被切开',
      blocks: [
        { t: 'p', html: '一个缓存由 S 个**组**（set）组成，每组有 E 条**线路**（line），每条线路存放一个 B 字节的**块**（block）。所以缓存总容量 = S × E × B。参数 (S, E, B) 决定了缓存的「形状」。' },
        { t: 'p', html: '访问一个 m 位地址时，硬件把它切成三段：`t` 位标记（tag）、`s` 位组索引（set index）、`b` 位块偏移（offset），满足 `m = t + s + b`，且 `S = 2^s`、`B = 2^b`。' },
        { t: 'fig', svg: '<svg viewBox="0 0 660 150" width="660" role="img" aria-label="缓存地址划分">'
          + '<text x="14" y="22" font-size="11" fill="#79818c" font-family="ui-monospace,Consolas,monospace">地址 0x0000_1A4C（32 位示例：S=8, B=16）</text>'
          + '<rect x="14" y="34" width="380" height="40" rx="5" fill="#eaf1f8" stroke="#c2d6e8"/>'
          + '<text x="204" y="59" font-size="12" fill="#1f4e79" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">t = 25 位（tag）</text>'
          + '<rect x="396" y="34" width="120" height="40" rx="5" fill="#fbf1e8" stroke="#d8c3ab"/>'
          + '<text x="456" y="59" font-size="12" fill="#7a3b12" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">s = 3 位</text>'
          + '<rect x="518" y="34" width="128" height="40" rx="5" fill="#e9f4ee" stroke="#bfdccd"/>'
          + '<text x="582" y="59" font-size="12" fill="#1f6b50" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">b = 4 位</text>'
          + '<text x="14" y="98" font-size="11.5" fill="#4a5058">tag：用来和组内每条线路的标记比对，确认「是不是我要的那一块」</text>'
          + '<text x="14" y="118" font-size="11.5" fill="#4a5058">set：定位到唯一一组（直接映射时就是唯一一行）</text>'
          + '<text x="14" y="138" font-size="11.5" fill="#4a5058">offset：块内第几个字节</text>'
          + '<line x1="396" y1="80" x2="456" y2="90" stroke="#c9c3b4"/>'
          + '<line x1="518" y1="80" x2="582" y2="90" stroke="#c9c3b4"/>'
          + '</svg>' },
        { t: 'table', head: ['类型', '参数特点', '冲突情况'], rows: [
          ['直接映射', 'E = 1', '每个组只有一行，不同 tag 映射到同一组就互相踢出'],
          ['组相联', '1 < E < 容量/B', '组内有 E 个位置可选，冲突概率降低'],
          ['全相联', 'S = 1', '只有一个组，任何块都能放，只有容量缺失']
        ] },
        { t: 'p', html: '查找过程只有三步：用 `s` 找到组 → 把 `t` 与该组每条有效线路的 tag 比较 → 命中则用 `b` 取出字节。**比较是并行进行的**，所以 E 越大，硬件越贵。这就是为什么 L1 通常 8 路组相联，而不是全相联。' },
        { t: 'demo', i: 0 }
      ]
    },
    {
      id: 'perf', title: '缺失、替换与写策略',
      blocks: [
        { t: 'p', html: '未命中时缓存要决定「踢掉谁」。常用 **LRU**（最近最少使用），但精确 LRU 在 E 大时太贵，实际硬件用近似 LRU（比如每行一个 1 位「最近是否被用过」）。' },
        { t: 'p', html: '缺失分三类（**3C 模型**）：**强制缺失**（第一次访问，无法避免）、**容量缺失**（工作集大于缓存）、**冲突缺失**（映射冲突，组相联可缓解）。分析性能时先判断缺失属于哪一类，才知道该优化什么。' },
        { t: 'table', head: ['策略', '做法', '适用'], rows: [
          ['写直达 + 非写分配', '每次写都更新内存，缺失时直接写内存不载入', '写少、一致性要求高'],
          ['写回 + 写分配', '只改缓存并置脏位，驱逐时才写回；缺失时先载入', '现代 CPU 的默认选择']
        ] },
        { t: 'p', html: '性能用 **AMAT**（平均访存时间）衡量：`AMAT = 命中时间 + 缺失率 × 缺失代价`。注意缺失代价包含「取回整块」的时间，所以块越大，单次缺失越贵，但空间局部性好时缺失率会下降——这是一个需要权衡的参数。' },
        { t: 'code', lang: 'c', title: '按块（blocking）优化矩阵乘法', code: String.raw`// 朴素版本：内层每次都要换一行，缓存反复被冲掉
for (i = 0; i < n; i++)
  for (j = 0; j < n; j++)
    for (k = 0; k < n; k++)
      C[i][j] += A[i][k] * B[k][j];

// 分块版本：把工作集压到缓存容量以内
for (ii = 0; ii < n; ii += BS)
  for (jj = 0; jj < n; jj += BS)
    for (kk = 0; kk < n; kk += BS)
      for (i = ii; i < ii + BS; i++)
        for (j = jj; j < jj + BS; j++)
          for (k = kk; k < kk + BS; k++)
            C[i][j] += A[i][k] * B[k][j];` },
        { t: 'note', kind: 'key', title: '优化内存的三条经验', html: '① 让内层循环访问连续地址（步长为 1）；② 让重复使用的数据能装进缓存（分块）；③ 避免「跨步访问同一组」的 2 的幂次步长（会引发冲突缺失）。这三条往往比换算法更能提升实际性能。' },
        { t: 'note', kind: 'link', title: '下一站的伏笔', html: '第 7 章会把「缓存」这个概念搬到地址空间上：虚拟页就是「块」，DRAM 是「下一层」，页表是「tag 表」，TLB 是「页表的缓存」。你现在理解的每一个术语，在虚拟内存里都会有一个对应物。' }
      ]
    }
  ],
  terms: [
    { term: 'SRAM', en: 'Static RAM', def: '6 晶体管存储单元，不需刷新，速度快成本高，用于寄存器与缓存。' },
    { term: 'DRAM', en: 'Dynamic RAM', def: '1 晶体管 + 1 电容，需周期性刷新，密度高，用于主存。' },
    { term: '局部性', en: 'locality', def: '时间局部性（刚用过的还会用）与空间局部性（相邻地址会被一起用）。' },
    { term: '缓存行 / 块', en: 'cache line / block', def: '缓存与内存之间搬运数据的单位，通常 64 字节。' },
    { term: '组相联', en: 'set associativity', def: '每组有 E 条线路，块可放在组内任意一路，E=1 为直接映射。' },
    { term: 'tag / set / offset', en: 'address fields', def: '地址的三段切分：标记、组索引、块内偏移。' },
    { term: 'LRU', en: 'least recently used', def: '替换最近最少使用的块，硬件常用近似实现。' },
    { term: '强制缺失', en: 'compulsory miss', def: '第一次访问某个块必然缺失，也叫冷缺失，无法通过增大缓存消除。' },
    { term: '冲突缺失', en: 'conflict miss', def: '多个块映射到同一组互相驱逐，增大相联度可缓解。' },
    { term: '写回', en: 'write-back', def: '只更新缓存并置脏位，被驱逐时才写回内存。' },
    { term: 'AMAT', en: 'average memory access time', def: '命中时间 + 缺失率 × 缺失代价，衡量存储层次性能的核心指标。' },
    { term: '分块', en: 'blocking', def: '把大计算切成能装进缓存的小块，提高时间局部性。' }
  ],
  takeaway: [
    '存储层次靠「每一层都是下层的缓存」来掩盖速度差。',
    '局部性是性能的根本来源；步长为 1 的访问几乎总是最优。',
    '地址被切成 tag/set/offset，缓存查找就是一次并行比较。',
    '缺失分强制、容量、冲突三类，不同类别对应不同优化手段。',
    'AMAT 把命中率与缺失代价联系起来，是评估优化的通用公式。'
  ],
  quiz: [
    {
      q: '缓存参数为 S=8、E=2、B=16，总容量是多少？',
      opts: ['128 字节', '256 字节', '512 字节', '1024 字节'],
      a: 1,
      exp: '容量 = S × E × B = 8 × 2 × 16 = 256 字节。注意容量不含 tag 与有效位等元数据。'
    },
    {
      q: '一个 32 位地址，缓存 S=64、B=32，tag 有多少位？',
      opts: ['21', '22', '26', '27'],
      a: 0,
      exp: 's = log2(64) = 6，b = log2(32) = 5，tag = 32 − 6 − 5 = 21 位。'
    },
    {
      q: '列优先遍历二维数组比行优先慢得多，主要原因是？',
      opts: ['列优先的指令更多', '每次访问跨越大步长，缓存行里的其余数据被浪费', '编译器不支持列优先', '列优先会触发缺页'],
      a: 1,
      exp: 'C 数组按行存放，列优先遍历的步长是 N*4 字节，每个缓存行只用到一个元素，空间局部性完全浪费，缺失率极高。'
    },
    {
      q: 'AMAT = 2 + 0.05 × 80，结果是多少周期？',
      opts: ['6', '4', '82', '2.05'],
      a: 0,
      exp: '2 + 4 = 6 周期。命中时间 2 周期，5% 的访问要付出 80 周期缺失代价。'
    },
    {
      q: '哪种缺失无法通过增大缓存容量消除？',
      opts: ['强制缺失', '容量缺失', '冲突缺失', '全部都可以'],
      a: 0,
      exp: '强制缺失是第一次访问某块时必然发生的（冷缺失），任何缓存都躲不掉；容量与冲突缺失可以通过增大容量或提高相联度缓解。'
    },
    {
      q: '写回（write-back）策略相比写直达的优势是？',
      opts: ['实现更简单', '减少对下一级存储器的写流量', '不需要脏位', '保证内存永远最新'],
      a: 1,
      exp: '写回只在块被驱逐时写一次内存，多次写同一块只产生一次写回；代价是需要脏位，且内存中的数据可能暂时过期。'
    }
  ]
});
