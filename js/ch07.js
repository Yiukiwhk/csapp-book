window.CHAPTERS = window.CHAPTERS || [];
window.CHAPTERS.push({
  id: 'ch07', num: 7,
  title: '虚拟内存',
  subtitle: '地址翻译、缺页、内存映射与动态分配',
  minutes: 70,
  tags: ['虚拟内存', '页表', 'TLB', '缺页', 'mmap', 'malloc', '碎片'],
  lead: '每个进程都以为自己独占一整块内存，地址从 0 开始、连续、互不干扰。这是一场由硬件（MMU）和内核合谋维持的骗局，代价是每次访存都要多查一次表——而 TLB 让这个代价几乎为零。本章讲清三件事：地址怎么翻译、缺页时发生了什么、`malloc` 到底从哪儿拿内存。',
  objectives: [
    '把虚拟地址拆成 VPN 与 VPO，说明页表项里各字段的作用',
    '解释 TLB、页表、缓存三者在一次访存中的协作顺序',
    '完整叙述一次缺页故障的处理流程，包括写时复制',
    '解释内部碎片与外部碎片的成因，说明隐式空闲链表的工作方式'
  ],
  demo: [
    {
      title: '地址翻译：从虚拟地址到物理地址',
      mount: function (el) {
        el.innerHTML = '<p class="demo-desc">32 位虚拟地址、4 KB 页、两级页表（10 + 10 + 12 位）。输入地址，看它如何被逐级翻译；连续翻译同一页会命中 TLB。</p>'
          + '<div class="row"><label class="field">虚拟地址 0x<input type="text" data-va value="00403A2C" size="10"></label>'
          + '<button class="btn sm" data-p="00403A2C">热页</button>'
          + '<button class="btn sm" data-p="00403A2D">同页 +1</button>'
          + '<button class="btn sm" data-p="0000C000">换页</button>'
          + '<button class="btn sm" data-p="0001F000">另一页</button></div>'
          + '<div style="margin-top:12px"><div class="fseg" style="height:30px">'
          + '<div class="s-exp" style="flex:0 0 44%" data-b1>VPN1</div>'
          + '<div class="s-exp" style="flex:0 0 44%;background:#357f8c" data-b2>VPN2</div>'
          + '<div class="s-frac" data-b3>offset</div></div>'
          + '<div class="fseg-labels"><span style="flex:0 0 44%">VPN1（10 位，一级索引）</span><span style="flex:0 0 44%">VPN2（10 位，二级索引）</span><span>VPO（12 位）</span></div></div>'
          + '<div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:10px">'
          + '<div style="flex:1 1 300px;min-width:240px"><div data-steps style="font-size:12.3px;line-height:1.85"></div></div>'
          + '<div style="flex:1 1 210px;min-width:190px"><div class="dim" style="font-size:11px;margin-bottom:4px">TLB（8 项，全相联）</div>'
          + '<div data-tlb style="font-family:ui-monospace,Consolas,monospace;font-size:11px"></div></div></div>'
          + '<div class="stat-grid"><div class="stat"><div class="st-l">页号 VPN</div><div class="st-v" data-vpn>—</div></div>'
          + '<div class="stat"><div class="st-l">物理页框 PPN</div><div class="st-v" data-ppn>—</div></div>'
          + '<div class="stat hl"><div class="st-l">物理地址</div><div class="st-v" data-pa>—</div></div>'
          + '<div class="stat"><div class="st-l">本次访存</div><div class="st-v" data-cost style="font-size:12px">—</div></div></div>'
          + '<p class="demo-note" data-msg></p>';

        var tlb = [];   // {vpn, ppn, age}
        var clock = 0;

        function l1Valid(i) { return i % 16 !== 15; }
        function l2Valid(i, j) { return j % 32 !== 31; }
        function l1Ppn(i) { return 0x200 + i; }
        function l2Ppn(i, j) { return ((i * 97 + j * 13 + 0x3100) % 0x3F000) + 0x1000; }

        function translate() {
          var hex = (el.querySelector('[data-va]').value || '').replace(/[^0-9a-fA-F]/g, '').slice(0, 8) || '0';
          var va = parseInt(hex, 16) >>> 0;
          var vpn = va >>> 12, off = va & 0xfff;
          var v1 = vpn >>> 10, v2 = vpn & 0x3ff;
          el.querySelector('[data-b1]').textContent = v1 + '  (0x' + v1.toString(16).toUpperCase() + ')';
          el.querySelector('[data-b2]').textContent = v2 + '  (0x' + v2.toString(16).toUpperCase() + ')';
          el.querySelector('[data-b3]').textContent = '0x' + off.toString(16).toUpperCase().padStart(3, '0');
          el.querySelector('[data-vpn]').textContent = '0x' + vpn.toString(16).toUpperCase();

          clock++;
          var hit = null;
          for (var i = 0; i < tlb.length; i++) if (tlb[i].vpn === vpn) hit = tlb[i];
          var steps = [], ppn = null, tlbHit = false, ok = true;

          steps.push('<div>① 拆分：VA = 0x' + va.toString(16).toUpperCase().padStart(8, '0') + ' → VPN=0x' + vpn.toString(16).toUpperCase() + '，VPO=0x' + off.toString(16) + '</div>');
          steps.push('<div>② 查 TLB：VPN 0x' + vpn.toString(16).toUpperCase() + ' → ' + (hit ? '<span style="color:#1f6b50">命中，PPN=0x' + hit.ppn.toString(16).toUpperCase() + '</span>' : '<span style="color:#a2382a">未命中</span>') + '</div>');

          if (hit) { hit.age = clock; ppn = hit.ppn; tlbHit = true; }
          else {
            steps.push('<div>③ 查一级页表：PTE1[' + v1 + '] → ' + (l1Valid(v1) ? '有效，二级页表基址 = 0x' + l1Ppn(v1).toString(16).toUpperCase() : '<span style="color:#a2382a">无效</span>') + '</div>');
            if (!l1Valid(v1)) { ok = false; }
            else {
              steps.push('<div>④ 查二级页表：PTE2[' + v2 + '] → ' + (l2Valid(v1, v2) ? '有效，PPN = 0x' + l2Ppn(v1, v2).toString(16).toUpperCase() : '<span style="color:#a2382a">无效（缺页）</span>') + '</div>');
              if (!l2Valid(v1, v2)) ok = false;
              else {
                ppn = l2Ppn(v1, v2);
                tlb.push({ vpn: vpn, ppn: ppn, age: clock });
                if (tlb.length > 8) { tlb.sort(function (a, b) { return a.age - b.age; }); tlb.shift(); }
                steps.push('<div>⑤ 填充 TLB（淘汰最久未用的项）</div>');
              }
            }
          }

          if (ok && ppn != null) {
            var pa = ppn * 0x1000 + off;
            el.querySelector('[data-ppn]').textContent = '0x' + ppn.toString(16).toUpperCase();
            el.querySelector('[data-pa]').textContent = '0x' + pa.toString(16).toUpperCase().padStart(8, '0');
            steps.push('<div>⑥ 拼接：物理地址 = PPN × 4096 + 偏移 = <b>0x' + pa.toString(16).toUpperCase() + '</b></div>');
          } else {
            el.querySelector('[data-ppn]').textContent = '—';
            el.querySelector('[data-pa]').textContent = '缺页';
            steps.push('<div style="color:#a2382a">⑥ 触发缺页故障：内核分配页框 → 从磁盘载入 → 更新 PTE → 重新执行这条指令</div>');
          }

          el.querySelector('[data-cost]').textContent = tlbHit ? 'TLB 命中：1 次内存访问' : (ok ? 'TLB 未命中：3 次内存访问' : '缺页：内核介入');
          el.querySelector('[data-steps]').innerHTML = steps.join('');

          var rows = '';
          for (var t = 0; t < 8; t++) {
            var e = tlb[t];
            var isCur = e && e.vpn === vpn;
            rows += '<div style="padding:2px 6px;border-radius:4px;' + (isCur ? 'background:#e9f4ee;color:#1f6b50;font-weight:600' : 'color:#6c7784') + '">'
              + (e ? 'VPN 0x' + e.vpn.toString(16).toUpperCase() + ' → 0x' + e.ppn.toString(16).toUpperCase() : '— 空 —') + '</div>';
          }
          el.querySelector('[data-tlb]').innerHTML = rows;
          el.querySelector('[data-msg]').textContent = tlbHit
            ? 'TLB 命中是最常见的情形：页表项被缓存住了，地址翻译几乎不花时间。试试点「同页 +1」——VPN 不变，仍然命中。'
            : 'TLB 未命中时要走完整的两级页表查询，这就是为什么增加页表级数会提高未命中代价，也让 TLB 的覆盖率（页大小）变得重要。';
        }

        el.addEventListener('input', function (e) {
          if (e.target.matches('[data-va]')) translate();
        });
        el.addEventListener('click', function (e) {
          var b = e.target.closest('[data-p]');
          if (b) { el.querySelector('[data-va]').value = b.getAttribute('data-p'); translate(); }
        });
        translate();
      }
    }
  ],
  sections: [
    {
      id: 'why', title: '虚拟内存解决了什么问题',
      blocks: [
        { t: 'p', html: '虚拟内存不是「让内存变大」这么简单，它一次性解决了四个问题：' },
        { t: 'ul', items: [
          '**把主存当作磁盘的缓存**：只有活跃的页面在内存里，其余留在磁盘。这让人能运行比物理内存更大的程序。',
          '**提供一致的地址空间**：每个进程都从 0 开始，看到一片连续的虚拟地址，不用关心物理内存在哪、碎片如何。',
          '**简化链接与加载**：链接器可以假设代码从固定虚拟地址开始，共享库也能被映射到任意位置。',
          '**提供内存保护**：页表项里有读写执行权限，一个进程无法碰另一个进程的内存。'
        ] },
        { t: 'p', html: '核心思路是把第 4 章的缓存概念放大：**虚拟页（VP）是「块」，物理内存是「下一层缓存」，磁盘是「后备存储」**。一次访存就是一次缓存查找——命中则直接访问，未命中（缺页）就去磁盘取。' },
        { t: 'note', kind: 'key', title: '一句话概括', html: '虚拟内存 = 以「页」为单位的地址翻译 + 按需调页 + 权限检查。它同时是缓存机制、内存管理机制和保护机制。' }
      ]
    },
    {
      id: 'pagetable', title: '地址空间与页表',
      blocks: [
        { t: 'p', html: '一个 N 位的虚拟地址被切成两段：低 p 位是**页内偏移**（VPO），高 n−p 位是**虚拟页号**（VPN）。页大小 2^p 通常是 4 KB，所以 p = 12。物理地址同理分成 PPN 与 PPO，且 **PPO = VPO**——页内偏移不需要翻译。' },
        { t: 'p', html: '**页表**是一个数组，每个进程一份，索引是 VPN，表项叫 **PTE**。PTE 里至少有：有效位（是否在内存）、物理页号 PPN、权限位（读/写/执行、用户/内核）、脏位（是否被修改）、访问位（是否被读过，供 LRU 使用）。' },
        { t: 'fig', svg: '<svg viewBox="0 0 680 200" width="680" role="img" aria-label="页表翻译">'
          + '<text x="14" y="20" font-size="11" fill="#4b5560">一次地址翻译（单级页表，仅示意）</text>'
          + '<rect x="14" y="34" width="150" height="42" rx="6" fill="#eaf1f8" stroke="#c2d6e8"/>'
          + '<text x="89" y="52" font-size="10.5" fill="#1f4e79" text-anchor="middle">虚拟地址</text>'
          + '<text x="89" y="67" font-size="9.5" fill="#5c7d9c" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">VPN | VPO</text>'
          + '<line x1="164" y1="55" x2="196" y2="55" stroke="#9fb0c0" stroke-width="1.4" marker-end="url(#a7)"/>'
          + '<text x="180" y="46" font-size="9" fill="#8b8477">VPN</text>'
          + '<rect x="196" y="28" width="110" height="54" rx="6" fill="#f0edf8" stroke="#d8d0ea"/>'
          + '<text x="251" y="48" font-size="10" fill="#5a4a8a" text-anchor="middle">页表基址寄存器</text>'
          + '<text x="251" y="64" font-size="9.5" fill="#7a6fa0" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">PTBR</text>'
          + '<line x1="306" y1="55" x2="338" y2="55" stroke="#9fb0c0" stroke-width="1.4" marker-end="url(#a7)"/>'
          + '<rect x="338" y="26" width="140" height="120" rx="6" fill="#fff" stroke="#d3dde6"/>'
          + [[0, 'PTE 0'], [1, 'PTE 1'], [2, 'PTE 2'], [3, '…']].map(function (r) {
            return '<rect x="344" y="' + (32 + r[0] * 27) + '" width="128" height="22" rx="3" fill="' + (r[0] === 1 ? '#fdf4e3' : '#faf9f4') + '" stroke="#e8e5da"/>'
              + '<text x="352" y="' + (47 + r[0] * 27) + '" font-size="9.5" fill="#6c7784" font-family="ui-monospace,Consolas,monospace">' + r[1] + '</text>'
              + (r[0] === 1 ? '<text x="440" y="' + (47 + r[0] * 27) + '" font-size="9" fill="#94620f" text-anchor="end">有效 · PPN · 权限</text>' : '');
          }).join('')
          + '<line x1="478" y1="86" x2="512" y2="86" stroke="#9fb0c0" stroke-width="1.4" marker-end="url(#a7)"/>'
          + '<rect x="512" y="34" width="150" height="42" rx="6" fill="#e9f4ee" stroke="#bfdccd"/>'
          + '<text x="587" y="52" font-size="10.5" fill="#1f6b50" text-anchor="middle">物理地址</text>'
          + '<text x="587" y="67" font-size="9.5" fill="#5c8570" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">PPN | PPO</text>'
          + '<text x="14" y="136" font-size="10.5" fill="#79818c">VPO 直接搬到 PPO，不做任何翻译——这是页大小为 2 的幂的直接好处。</text>'
          + '<text x="14" y="156" font-size="10.5" fill="#79818c">若 PTE 有效位为 0，则触发缺页故障，而不是返回错误。</text>'
          + '<text x="14" y="176" font-size="10.5" fill="#79818c">64 位系统用四级页表（9/9/9/9/12），避免为每个进程维护一张巨大的单级表。</text>'
          + '<defs><marker id="a7" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7 z" fill="#9fb0c0"/></marker></defs>'
          + '</svg>' },
        { t: 'p', html: '为什么需要多级页表？48 位虚拟地址、4 KB 页意味着 2³⁶ 个页。如果每项 8 字节，单级页表要 512 GB——每个进程都要这么多，显然不可能。四级页表让「未使用的地址区间」不占任何空间：只有真正用到的部分才有下级表。' },
        { t: 'note', kind: 'tip', title: '记住这个位划分', html: '48 位 VA = 9 + 9 + 9 + 9 + 12。每级页表有 2⁹ = 512 项，正好填满一个 4 KB 页面。所以页表本身也是「页」，可以被换出、可以被缓存——这个自洽的设计是虚拟内存优雅的地方。' }
      ]
    },
    {
      id: 'translation', title: 'TLB：页表的缓存',
      blocks: [
        { t: 'p', html: '如果每次访存都要先读页表（而页表本身在内存里），一条指令就要访问内存两次，性能直接减半。**TLB**（Translation Lookaside Buffer）是 MMU 内部的一小块高速缓存，专门缓存「VPN → PPN」的映射。' },
        { t: 'p', html: 'TLB 通常 64–128 项、4–8 路组相联，命中只需 1 个周期。因为程序有很强的局部性，几十项的 TLB 就能覆盖绝大多数访问。TLB 未命中的代价是 10–100 个周期（页表遍历），比缺页（数百万周期）小得多。' },
        { t: 'p', html: '一次访存的完整顺序是：**TLB 查找 → （未命中则）页表遍历 → 得到物理地址 → 查数据缓存（L1/L2/L3） → 访问内存**。注意 TLB 与数据缓存是串联的：地址必须先翻译，才能查缓存（除非用虚拟索引的 VIPT 优化）。' },
        { t: 'demo', i: 0 },
        { t: 'note', kind: 'warn', title: '页大小是个权衡', html: '页越大，TLB 覆盖的地址范围越大、页表越浅，但内部碎片越严重（一个 2 MB 的大页可能只用了几 KB）。Linux 因此同时支持 4 KB 与 2 MB 大页（`madvise(MADV_HUGEPAGE)`），数据库常靠大页把 TLB 未命中降到最低。' }
      ]
    },
    {
      id: 'fault', title: '缺页、写时复制与内存映射',
      blocks: [
        { t: 'p', html: '当 PTE 的有效位为 0，CPU 触发**缺页故障**，控制权交给内核的缺页处理程序。它要做七件事：' },
        { t: 'ol', items: [
          '检查这个虚拟地址是否合法（是否在进程的 VMA 范围内）——不合法则发 SIGSEGV。',
          '在物理内存中找到一个牺牲页（空闲页或按 LRU 淘汰一个页）。',
          '如果牺牲页是脏的，把它写回磁盘。',
          '从磁盘读入所需页面到空闲页框。',
          '更新页表项：填入 PPN、置有效位、设置权限。',
          '返回用户程序，**重新执行**那条出错的指令。',
          '如果物理内存已满且都在使用，可能要先换出其他页——这就是「抖动」（thrashing）的来源。'
        ] },
        { t: 'p', html: '**写时复制**（copy-on-write）是虚拟内存最漂亮的应用之一。`fork` 时不需要真的复制整个地址空间，只要把父子进程的页表项都标记为**只读**并共享物理页。任何一方写入时触发保护故障，内核才复制那一页并恢复可写。这让 fork 从「复制几百 MB」变成「复制几百个页表项」。' },
        { t: 'p', html: '**内存映射**（`mmap`）把文件的一段直接映射到虚拟地址空间。读写这块内存就等于读写文件，由内核负责按需调页与写回。共享库的加载、大文件的随机访问、进程间共享内存都靠它。' },
        { t: 'code', lang: 'c', title: 'mmap 的典型用法', code: String.raw`int fd = open("data.bin", O_RDWR);
struct stat st; fstat(fd, &st);

char *p = mmap(NULL, st.st_size, PROT_READ | PROT_WRITE,
               MAP_SHARED, fd, 0);
if (p == MAP_FAILED) { perror("mmap"); return 1; }

p[0] = 'X';            // 直接改文件内容，由内核在合适的时机写回
msync(p, st.st_size, MS_SYNC);
munmap(p, st.st_size);
close(fd);

// 匿名映射：不关联文件，用于分配大块内存
void *q = mmap(NULL, 1 << 20, PROT_READ | PROT_WRITE,
               MAP_PRIVATE | MAP_ANONYMOUS, -1, 0);` },
        { t: 'note', kind: 'link', title: '与第 4 章、第 6 章的呼应', html: '缺页是第 6 章「故障」类异常的实例：**可恢复、重新执行当前指令**。而「DRAM 是磁盘的缓存」正是第 4 章缓存逻辑的放大版——同样是组相联（全相联）、同样的 LRU 替换、同样的 AMAT 公式。' }
      ]
    },
    {
      id: 'malloc', title: '动态内存分配：malloc 与碎片',
      blocks: [
        { t: 'p', html: '程序运行时需要「大小未知、生命周期不定」的内存，这就是**堆**。C 用 `malloc/free` 管理它，而 `malloc` 自己也是建立在 `brk`/`sbrk` 与 `mmap` 之上的：小块内存从堆顶扩展，大块（通常 > 128 KB）直接 `mmap` 一块独立区域。' },
        { t: 'p', html: '分配器面对的核心矛盾是：**吞吐量**（快）与**内存利用率**（省）。它必须在不知道未来请求序列的情况下，决定把哪块空闲区域给出去、如何合并释放的块。' },
        { t: 'table', head: ['碎片类型', '含义', '例子'], rows: [
          ['内部碎片', '分配出去的块比请求的大，多出的部分浪费在块内', '对齐填充、最小块大小 16 字节'],
          ['外部碎片', '空闲内存总量够，但没有一块连续的足够大', '交替申请 8 字节与 1 KB，释放 1 KB 后留下空洞']
        ] },
        { t: 'fig', svg: '<svg viewBox="0 0 680 168" width="680" role="img" aria-label="隐式空闲链表块结构">'
          + '<text x="14" y="18" font-size="11" fill="#4b5560">隐式空闲链表：靠块头部的长度字段走到下一块</text>'
          + '<rect x="14" y="34" width="92" height="40" rx="4" fill="#eaf1f8" stroke="#c2d6e8"/>'
          + '<text x="60" y="52" font-size="9.5" fill="#1f4e79" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">头部 8 字节</text>'
          + '<text x="60" y="66" font-size="9" fill="#5c7d9c" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">size | a</text>'
          + '<rect x="106" y="34" width="230" height="40" rx="4" fill="#fdf9f0" stroke="#eadfc4"/>'
          + '<text x="221" y="58" font-size="10" fill="#94620f" text-anchor="middle">有效载荷（payload，用户可用）</text>'
          + '<rect x="336" y="34" width="92" height="40" rx="4" fill="#eaf1f8" stroke="#c2d6e8"/>'
          + '<text x="382" y="52" font-size="9.5" fill="#1f4e79" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">填充</text>'
          + '<text x="382" y="66" font-size="9" fill="#5c7d9c" text-anchor="middle">对齐到 8/16</text>'
          + '<rect x="428" y="34" width="92" height="40" rx="4" fill="#f0edf8" stroke="#d8d0ea"/>'
          + '<text x="474" y="52" font-size="9.5" fill="#5a4a8a" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">脚部 8 字节</text>'
          + '<text x="474" y="66" font-size="9" fill="#7a6fa0" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">size | a</text>'
          + '<text x="530" y="58" font-size="10" fill="#79818c">← 复制头部，用于向前合并</text>'
          + '<text x="14" y="104" font-size="10.5" fill="#4a5058">低 3 位是标志：最低位 a 表示「已分配」，其余位留给对齐或标记前一块状态。</text>'
          + '<text x="14" y="124" font-size="10.5" fill="#4a5058">size 包含头部与填充，永远是 8 的倍数，所以低 3 位可自由用作标志。</text>'
          + '<text x="14" y="144" font-size="10.5" fill="#4a5058">有了头部与脚部的「边界标记」，free 时就能 O(1) 找到前后块并合并，避免外部碎片累积。</text>'
          + '</svg>' },
        { t: 'p', html: '最朴素的实现是**隐式空闲链表**：所有块串成一条链（不存指针，靠 size 走到下一块），分配时用**首次适配**（first fit）从头扫到第一个够大的块。缺点是分配时间与块总数成正比。' },
        { t: 'table', head: ['策略', '优点', '缺点'], rows: [
          ['首次适配', '快（往往在前面就找到）、易实现', '小碎片容易堆积在链表前部'],
          ['最佳适配', '剩余空洞最小', '要扫全表，慢；产生大量难以利用的微小碎片'],
          ['分离空闲链表', '按大小分级，分配接近 O(1)', '实现复杂，需要维护多个链表'],
          ['显式空闲链表', '只遍历空闲块，快', '需要额外指针，最小块更大']
        ] },
        { t: 'p', html: '工业级分配器（glibc 的 ptmalloc、Google 的 tcmalloc、Facebook 的 jemalloc）都用**分离存储 + 每线程缓存**：按大小分成几十个等级，每个等级一条链表，小请求直接从线程本地缓存拿，避免锁竞争。' },
        { t: 'note', kind: 'warn', title: 'free 之后不要再碰它', html: '`free(p)` 只把块标记为空闲，指针 p 仍然指向同一地址。继续使用就是 **use-after-free**，是安全漏洞的重灾区（可能读到已分配给别人的数据）。把它置为 NULL 只是习惯，真正的问题是「还有没有别的指针指向它」。' }
      ]
    }
  ],
  terms: [
    { term: '虚拟内存', en: 'virtual memory', def: '用地址翻译把主存当作磁盘缓存的机制，同时提供隔离与保护。' },
    { term: '页 / 页框', en: 'page / frame', def: '虚拟地址空间的固定大小块（4 KB）与对应的物理内存块。' },
    { term: '页表', en: 'page table', def: '以 VPN 为索引的 PTE 数组，每进程一份，记录映射与权限。' },
    { term: 'PTE', en: 'page table entry', def: '页表项，包含有效位、物理页号、读写执行权限、脏位与访问位。' },
    { term: 'TLB', en: 'translation lookaside buffer', def: 'MMU 内缓存 VPN→PPN 映射的高速相联存储器。' },
    { term: '缺页', en: 'page fault', def: '访问的页不在内存时触发的故障异常，内核调页后重新执行指令。' },
    { term: '写时复制', en: 'copy-on-write', def: 'fork 时共享只读页面，写入时才复制，大幅降低进程创建成本。' },
    { term: '内存映射', en: 'memory mapping (mmap)', def: '把文件或匿名内存映射到虚拟地址空间，按需调页。' },
    { term: '内部碎片', en: 'internal fragmentation', def: '分配块大于请求大小造成的块内浪费。' },
    { term: '外部碎片', en: 'external fragmentation', def: '空闲总量足够但没有连续的大块可用。' },
    { term: '边界标记', en: 'boundary tag', def: '块首尾都存 size，使释放时能 O(1) 找到相邻块并合并。' },
    { term: '分离空闲链表', en: 'segregated free list', def: '按大小分级维护多条空闲链表，使分配接近常数时间。' }
  ],
  takeaway: [
    '虚拟内存 = 地址翻译 + 按需调页 + 权限检查，一举解决容量、隔离、保护、共享。',
    'VPO 直接成为 PPO；只有 VPN 需要翻译，这是页大小为 2 的幂的好处。',
    'TLB 是页表的缓存，命中率决定了地址翻译的真实开销。',
    '缺页是「故障」：处理完要重新执行当前指令，程序无感。',
    'malloc 的难点不是分配，而是减少碎片与避免锁竞争。'
  ],
  quiz: [
    {
      q: '48 位虚拟地址、4 KB 页、四级页表，每级页表的索引位数是？',
      opts: ['8', '9', '10', '12'],
      a: 1,
      exp: '48 − 12 = 36 位用于页号，四级各 9 位（2⁹ = 512 项，正好一个 4 KB 页）。'
    },
    {
      q: '地址翻译过程中，哪一部分不需要翻译？',
      opts: ['VPN', 'VPO（页内偏移）', 'tag', '段选择子'],
      a: 1,
      exp: '页大小是 2 的幂，页内偏移在虚拟与物理地址中完全相同，直接搬过去即可。'
    },
    {
      q: 'TLB 未命中时通常发生什么？',
      opts: ['一定触发缺页', '硬件（或内核）遍历页表找到 PTE，并填入 TLB', '进程被终止', '数据缓存被清空'],
      a: 1,
      exp: 'TLB 只是页表的缓存，未命中意味着要走页表（多级遍历），找到 PTE 后填入 TLB。只有当 PTE 无效时才缺页。'
    },
    {
      q: '`fork` 之后父子进程的地址空间关系是？',
      opts: ['完全独立，立刻复制全部物理页', '共享全部页面，任一方写入都影响对方', '页表指向同一批只读页，写入时复制该页', '子进程没有地址空间'],
      a: 2,
      exp: '写时复制：fork 后页表项被标记为只读并共享物理页，任一方写入触发保护故障，内核才复制那一页。'
    },
    {
      q: '内部碎片与外部碎片的区别是？',
      opts: ['内部碎片在堆内，外部碎片在栈上', '内部碎片是块内浪费，外部碎片是空闲块之间无法利用的空洞', '两者是同一件事的不同叫法', '内部碎片只在 malloc 中出现'],
      a: 1,
      exp: '内部碎片是「给你的比你要的多」；外部碎片是「空闲总量够但没有连续的一块」。前者靠减小最小块/对齐改善，后者靠合并与分级策略改善。'
    },
    {
      q: '隐式空闲链表中的「脚部」有什么用？',
      opts: ['存储用户数据', '让释放时能 O(1) 找到前一个块，从而向前合并', '标记块是否被写过', '用于垃圾回收'],
      a: 1,
      exp: '只有头部时，只能靠 size 向后走；在块尾复制一份 size，就能从当前块位置减 8 读到前一块的大小，实现双向合并。'
    }
  ]
});
