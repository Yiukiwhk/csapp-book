window.CHAPTERS = window.CHAPTERS || [];
window.CHAPTERS.push({
  id: 'ch08', num: 8,
  title: '系统级 I/O',
  subtitle: '文件描述符、缓冲与重定向',
  minutes: 45,
  tags: ['文件描述符', 'read/write', 'RIO', 'dup2', '重定向', 'stdio'],
  lead: '在 Unix 里，「一切皆文件」不是比喻：磁盘文件、终端、管道、套接字，都通过同一组 `open/read/write/close` 访问。本章讲清这套接口的最小内核——文件描述符表如何工作，为什么 `dup2` 能实现重定向，以及为什么「用 printf 调试网络程序」经常出问题。',
  objectives: [
    '用 open/read/write/close 完成一次完整的文件读写，并处理短计数',
    '解释文件描述符表、打开文件表、v-node 表三层的分工',
    '画出 dup2 之后的描述符指向，说明重定向与共享偏移的原理',
    '说清标准 I/O 缓冲与 Unix I/O 混用时的风险'
  ],
  demo: [
    {
      title: '文件描述符表与 dup2 重定向',
      mount: function (el) {
        var ofiles, fdtab, nextId;
        function reset() {
          nextId = 4;
          ofiles = [
            { id: 1, path: '/dev/tty (stdin)', off: 0, refs: 1, kind: 'tty' },
            { id: 2, path: '/dev/tty (stdout)', off: 0, refs: 1, kind: 'tty' },
            { id: 3, path: '/dev/tty (stderr)', off: 0, refs: 1, kind: 'tty' }
          ];
          fdtab = [1, 2, 3];
        }
        function of(id) { return ofiles.filter(function (o) { return o.id === id; })[0]; }

        el.innerHTML = '<p class="demo-desc">三张表的模型：进程的 fd 表 → 系统级的打开文件表（含偏移） → inode。改一改，看重定向是怎么发生的。</p>'
          + '<div class="row"><button class="btn" data-act="open">open("log.txt")</button>'
          + '<button class="btn" data-act="write">write(1, "hello", 5)</button>'
          + '<button class="btn primary" data-act="dup2">dup2(3, 1)</button>'
          + '<button class="btn" data-act="close">close(3)</button>'
          + '<button class="btn" data-act="reset">重置</button></div>'
          + '<div style="display:flex;gap:18px;flex-wrap:wrap;margin-top:12px">'
          + '<div style="flex:0 0 210px;min-width:190px"><div class="dim" style="font-size:11px;margin-bottom:4px">进程的 fd 表</div><div data-fd></div></div>'
          + '<div style="flex:1 1 260px;min-width:230px"><div class="dim" style="font-size:11px;margin-bottom:4px">打开文件表（全系统共享）</div><div data-of></div></div></div>'
          + '<div data-log style="margin-top:11px;font-family:ui-monospace,Consolas,monospace;font-size:11.5px;background:#fbfaf6;border:1px solid #e8e5da;border-radius:7px;padding:9px;height:112px;overflow:auto;line-height:1.75"></div>'
          + '<p class="demo-note" data-msg></p>';

        function log(s) {
          var d = el.querySelector('[data-log]');
          d.innerHTML += s + '<br>'; d.scrollTop = d.scrollHeight;
        }
        function render() {
          el.querySelector('[data-fd]').innerHTML = fdtab.map(function (id, fd) {
            var o = id ? of(id) : null;
            return '<div class="tnode" style="padding:3px 0"><span class="leaf" style="min-width:150px;' + (fd === 1 ? 'border-color:#2f6da3;background:#eaf1f8' : '') + '">'
              + '<b>' + fd + '</b><span class="pid">→ ' + (o ? 'of#' + o.id + ' ' + o.path.split(' ')[0] : '（空）') + '</span></span></div>';
          }).join('') + '<div class="dim" style="font-size:10.5px;margin-top:4px">fd 只是数组下标，open 总是返回最小可用值</div>';

          el.querySelector('[data-of]').innerHTML = '<table class="fdtab"><thead><tr><th>项</th><th>文件</th><th>偏移</th><th>引用</th></tr></thead><tbody>'
            + ofiles.map(function (o) {
              var used = fdtab.indexOf(o.id) > -1;
              return '<tr style="' + (used ? '' : 'opacity:.42') + '"><td>of#' + o.id + '</td><td>' + o.path + '</td><td>' + o.off + '</td><td>' + o.refs + '</td></tr>';
            }).join('') + '</tbody></table>';
        }

        el.addEventListener('click', function (e) {
          var b = e.target.closest('[data-act]'); if (!b) return;
          var a = b.getAttribute('data-act');
          if (a === 'reset') { reset(); render(); el.querySelector('[data-log]').innerHTML = ''; el.querySelector('[data-msg]').textContent = '初始状态：0/1/2 指向终端。'; return; }
          if (a === 'open') {
            var id = nextId++;
            ofiles.push({ id: id, path: 'log.txt', off: 0, refs: 1, kind: 'file' });
            var free = 0; while (fdtab[free] != null) free++;
            fdtab[free] = id;
            log('open("log.txt") → 返回 ' + free + '（最小可用 fd），对应 of#' + id);
            el.querySelector('[data-msg]').textContent = 'open 返回的是当前最小的未使用描述符。此时写 fd ' + free + ' 会写进 log.txt，但 fd 1 仍然指向终端。';
          }
          if (a === 'write') {
            var o = of(fdtab[1]);
            if (!o) { log('fd 1 未打开，write 失败'); return; }
            o.off += 5;
            log('write(1, "hello", 5) → 写入 ' + (o.kind === 'tty' ? '终端' : o.path) + '，偏移 0 → ' + o.off);
            el.querySelector('[data-msg]').textContent = o.kind === 'tty'
              ? '此时 fd 1 还指向终端，所以你在屏幕上看到了 hello。'
              : '注意：fd 1 现在指向 log.txt，所以 printf 的输出跑到文件里了——这就是 shell 的 > 重定向。';
          }
          if (a === 'dup2') {
            if (fdtab[3] == null) { log('dup2(3,1) 失败：fd 3 未打开（先 open）'); return; }
            var oldId = fdtab[1];
            if (oldId && oldId !== fdtab[3]) of(oldId).refs--;
            fdtab[1] = fdtab[3];
            of(fdtab[1]).refs++;
            log('dup2(3, 1) → 关闭 fd 1 的旧指向，让 fd 1 与 fd 3 指向同一 of# 项');
            el.querySelector('[data-msg]').textContent = '关键点：fd 1 和 fd 3 现在指向同一个「打开文件表项」，因此共享文件偏移。写 fd 1 之后再读 fd 3，会从新的位置继续。';
          }
          if (a === 'close') {
            if (fdtab[3] == null) { log('close(3)：fd 3 本来就未打开'); return; }
            var id2 = fdtab[3];
            fdtab[3] = null;
            of(id2).refs--;
            log('close(3) → of#' + id2 + ' 引用数减 1；只要还有人指向它，文件就不会真正关闭');
            el.querySelector('[data-msg]').textContent = '这正是重定向的经典写法：dup2(fd, 1); close(fd); ——把新文件挂到 fd 1 上，再关掉临时描述符。';
          }
          render();
        });
        reset(); render();
        log('初始状态：fd 0/1/2 指向终端，of#1/2/3 各被引用一次');
        el.querySelector('[data-msg]').textContent = '初始状态：0/1/2 指向终端。先 open，再 dup2(3,1)，看 fd 1 的指向变化。';
      }
    }
  ],
  sections: [
    {
      id: 'unixio', title: 'Unix I/O：五个函数走天下',
      blocks: [
        { t: 'p', html: 'Linux 把所有 I/O 设备都抽象成**文件**。打开一个文件得到一个**文件描述符**（file descriptor，一个小的非负整数），之后所有操作都用它。这套接口只有五个核心函数：' },
        { t: 'table', head: ['函数', '作用', '返回值'], rows: [
          ['open(path, flags, mode)', '打开/创建文件，返回描述符', '失败返回 −1'],
          ['read(fd, buf, n)', '最多读 n 字节', '实际读到的字节数，0 表示 EOF，−1 表示出错'],
          ['write(fd, buf, n)', '写 n 字节', '实际写入字节数，可能小于 n'],
          ['lseek(fd, offset, whence)', '移动文件偏移', '新偏移'],
          ['close(fd)', '关闭描述符', '0 或 −1']
        ] },
        { t: 'p', html: '三个描述符在进程启动时就已打开：**0 标准输入、1 标准输出、2 标准错误**。它们通常指向终端，但 shell 可以在启动程序前把它们改成别的文件——这就是重定向。' },
        { t: 'code', lang: 'c', title: '一个完整的读写循环', code: String.raw`#include <fcntl.h>
#include <unistd.h>

int fd = open("in.txt", O_RDONLY);
if (fd < 0) { perror("open"); return 1; }

char buf[4096];
ssize_t n;
while ((n = read(fd, buf, sizeof buf)) > 0) {
    ssize_t off = 0;
    while (off < n) {                       // write 也可能只写一部分
        ssize_t w = write(STDOUT_FILENO, buf + off, n - off);
        if (w < 0) { perror("write"); close(fd); return 1; }
        off += w;
    }
}
if (n < 0) perror("read");
close(fd);` },
        { t: 'note', kind: 'warn', title: '短计数（short count）', html: '`read`/`write` 都可能只处理一部分数据：网络套接字、终端、被信号打断的系统调用都会造成短计数。**永远要写循环**，不要假设一次调用就完成。这是网络编程最常见的 bug 之一。' }
      ]
    },
    {
      id: 'rio', title: 'RIO：健壮的 I/O 封装',
      blocks: [
        { t: 'p', html: '教材提供了一个 **RIO**（Robust I/O）包，把「处理短计数」和「按行读取」封装起来：' },
        { t: 'ul', items: [
          '`rio_readn(fd, buf, n)`：读满 n 字节，除非遇到 EOF 或错误。',
          '`rio_writen(fd, buf, n)`：写满 n 字节，不会少写。',
          '`rio_readinitb(&rp, fd)`：初始化一个带缓冲的读结构。',
          '`rio_readlineb(&rp, buf, maxlen)`：读一行（含换行符），适合处理文本协议。'
        ] },
        { t: 'p', html: '带缓冲的版本内部维护一个 8 KB 的缓冲区：一次 `read` 尽量多读，之后从缓冲区里逐字节取。这样「按行读取」不会变成「每读一个字节就一次系统调用」——后者在网络上会慢上千倍。' },
        { t: 'code', lang: 'c', title: 'RIO 的核心：缓冲区', code: String.raw`static ssize_t rio_read(rio_t *rp, char *usrbuf, size_t n) {
    while (rp->rio_cnt <= 0) {              // 缓冲区空了
        rp->rio_cnt = read(rp->rio_fd, rp->rio_buf, sizeof(rp->rio_buf));
        if (rp->rio_cnt < 0) {
            if (errno != EINTR) return -1;  // 被信号打断就重试
        } else if (rp->rio_cnt == 0) {
            return 0;                       // EOF
        } else {
            rp->rio_bufptr = rp->rio_buf;
        }
    }
    size_t cnt = n < rp->rio_cnt ? n : rp->rio_cnt;
    memcpy(usrbuf, rp->rio_bufptr, cnt);
    rp->rio_bufptr += cnt;
    rp->rio_cnt -= cnt;
    return cnt;
}` },
        { t: 'note', kind: 'tip', title: '为什么网络编程不用 stdio', html: '`stdio` 的缓冲与 `select`/`epoll` 这类 I/O 多路复用不兼容：数据可能已经在内核缓冲区里，却被 stdio 提前读进了用户态缓冲区，导致 `select` 永远等不到可读事件。所以事件驱动服务器用 RIO 或非缓冲的 `read`。' }
      ]
    },
    {
      id: 'meta', title: '文件元数据与目录',
      blocks: [
        { t: 'p', html: '除了内容，文件还有**元数据**（metadata）：大小、类型、权限、所有者、修改时间，以及最重要的 **inode 号**。`stat` 与 `fstat` 用来读取它。' },
        { t: 'code', lang: 'c', title: '读元数据并判断类型', code: String.raw`struct stat st;
if (stat("a.txt", &st) < 0) { perror("stat"); return; }
printf("size = %ld bytes\n", (long)st.st_size);
printf("inode = %ld\n", (long)st.st_ino);

if (S_ISREG(st.st_mode))  printf("regular file\n");
else if (S_ISDIR(st.st_mode)) printf("directory\n");
else if (S_ISSOCK(st.st_mode)) printf("socket\n");` },
        { t: 'p', html: '**目录**也是一种文件，它的内容是「文件名 → inode 号」的映射表。所以「打开文件」在路径解析阶段其实要逐级读目录：`/home/me/a.txt` 先找到 `/`，再找 `home`，再找 `me`，最后找 `a.txt`。这也是为什么深层路径的查找更慢。' },
        { t: 'p', html: '**硬链接**是给同一个 inode 起多个名字（`link`）；**符号链接**是另存一个指向路径的小文件（`symlink`）。删除文件只是减少 inode 的链接计数，减到 0 且没有进程打开它，空间才真正释放。' }
      ]
    },
    {
      id: 'share', title: '文件共享、dup2 与重定向',
      blocks: [
        { t: 'p', html: '理解 I/O 的关键是这三层结构：' },
        { t: 'fig', svg: '<svg viewBox="0 0 660 214" width="660" role="img" aria-label="文件共享三层结构">'
          + '<text x="14" y="18" font-size="11" fill="#4b5560">进程 A 的 fd 表</text>'
          + '<text x="212" y="18" font-size="11" fill="#4b5560">打开文件表（系统级）</text>'
          + '<text x="470" y="18" font-size="11" fill="#4b5560">v-node 表</text>'
          + [[30, 'fd 0'], [56, 'fd 1'], [82, 'fd 2'], [108, 'fd 3']].map(function (r) {
            return '<rect x="14" y="' + r[0] + '" width="88" height="20" rx="4" fill="#eaf1f8" stroke="#c2d6e8"/>'
              + '<text x="24" y="' + (r[0] + 14) + '" font-size="10" fill="#1f4e79" font-family="ui-monospace,Consolas,monospace">' + r[1] + '</text>';
          }).join('')
          + [[26, '偏移 0 · 读'], [62, '偏移 12 · 写'], [98, '偏移 0 · 写']].map(function (r) {
            return '<rect x="196" y="' + r[0] + '" width="140" height="26" rx="4" fill="#fdf9f0" stroke="#eadfc4"/>'
              + '<text x="206" y="' + (r[0] + 17) + '" font-size="9.5" fill="#94620f" font-family="ui-monospace,Consolas,monospace">' + r[1] + '</text>';
          }).join('')
          + '<rect x="456" y="26" width="150" height="96" rx="6" fill="#fff" stroke="#d3dde6"/>'
          + '<text x="466" y="44" font-size="10" fill="#4a5058" font-family="ui-monospace,Consolas,monospace">inode 12345</text>'
          + '<text x="466" y="62" font-size="9.5" fill="#79818c">大小 / 权限 / 数据块</text>'
          + '<text x="466" y="80" font-size="9.5" fill="#79818c">链接计数</text>'
          + '<line x1="102" y1="40" x2="194" y2="38" stroke="#c9c3b4"/>'
          + '<line x1="102" y1="66" x2="194" y2="74" stroke="#c9c3b4"/>'
          + '<line x1="102" y1="92" x2="194" y2="110" stroke="#c9c3b4"/>'
          + '<line x1="336" y1="40" x2="454" y2="52" stroke="#c9c3b4"/>'
          + '<line x1="336" y1="76" x2="454" y2="74" stroke="#c9c3b4"/>'
          + '<line x1="336" y1="112" x2="454" y2="100" stroke="#c9c3b4"/>'
          + '<text x="14" y="160" font-size="10.5" fill="#4a5058">• fd 表是进程私有的：fork 会复制它，子进程得到独立的 fd 表。</text>'
          + '<text x="14" y="178" font-size="10.5" fill="#4a5058">• 打开文件表是全系统共享的，偏移量存在这里 → 父子进程会共享偏移。</text>'
          + '<text x="14" y="196" font-size="10.5" fill="#4a5058">• dup2 让两个 fd 指向同一个打开文件表项，因此「重定向」不需要复制数据。</text>'
          + '</svg>' },
        { t: 'p', html: '`dup2(oldfd, newfd)` 的效果是：关闭 `newfd` 原来的指向，让它与 `oldfd` 指向同一个打开文件表项。于是「写 fd 1 就等于写这个文件」。shell 的 `cmd > out.txt` 就是：打开 out.txt 得到 fd 3 → `dup2(3, 1)` → `close(3)` → `execve(cmd)`。' },
        { t: 'code', lang: 'c', title: '自己实现一次重定向', code: String.raw`int fd = open("out.txt", O_WRONLY | O_CREAT | O_TRUNC, 0644);
if (fd < 0) { perror("open"); exit(1); }

if (dup2(fd, STDOUT_FILENO) < 0) { perror("dup2"); exit(1); }
close(fd);                   // 原 fd 已经不需要了

printf("this line goes to out.txt\n");
fflush(stdout);              // 别忘了 flush` },
        { t: 'demo', i: 0 },
        { t: 'note', kind: 'warn', title: 'fork 之后偏移是共享的', html: '父子进程的 fd 表是各自独立的，但它们指向**同一个打开文件表项**，所以共享偏移。如果父子都从同一个 fd 读，读到的内容会被「分掉」而不是各读一份——需要各读一份时，应在 fork 后各自 `open` 一次。' }
      ]
    },
    {
      id: 'stdio', title: '标准 I/O 与它的陷阱',
      blocks: [
        { t: 'p', html: 'C 标准库在 Unix I/O 之上又包了一层 `FILE *`：`fopen/fread/fwrite/fprintf/fgets`。它带来两个好处：**带缓冲**（减少系统调用）与**格式化**（`printf` 的格式串）。' },
        { t: 'p', html: '但缓冲也带来三类经典问题：' },
        { t: 'ol', items: [
          '**输出顺序错乱**：`printf` 写进用户态缓冲区，`write(1, ...)` 直接进内核。两者混用时，屏幕上可能先出现后写的内容。解决：`fflush(stdout)` 或统一用一套接口。',
          '**fork 导致重复输出**：子进程复制了父进程的 stdio 缓冲区，退出时各 flush 一次，同一行被打印两遍。',
          '**与 select/epoll 不兼容**：stdio 可能已经预读走数据，导致多路复用等不到事件。'
        ] },
        { t: 'code', lang: 'c', title: '重复输出的经典现象', code: String.raw`int main() {
    printf("hello");        // 没有换行，输出到文件时留在缓冲区
    fork();
    return 0;
}
// 输出到终端（行缓冲）：打印一次
// 输出到文件（全缓冲）：父子各 flush 一次 → 打印两次
// 修复：在 fork 之前 fflush(stdout);` },
        { t: 'table', head: ['场景', '推荐接口', '原因'], rows: [
          ['普通文件读写', 'stdio（fopen/fread）', '缓冲 + 格式化，代码简洁'],
          ['网络套接字', 'RIO 或 read/write', '需要精确控制字节数与超时'],
          ['与 select 混合', '非缓冲 read/write', '避免预读破坏事件通知'],
          ['信号处理函数内', 'write（异步信号安全）', 'stdio 有锁，可能死锁']
        ] },
        { t: 'note', kind: 'link', title: '下一章就要用到', html: '第 9 章的 echo 服务器会用 `rio_readlineb` 逐行读取请求，用 `rio_writen` 回写响应——因为套接字上随时可能出现短计数与半关闭，标准 I/O 的缓冲会让问题更难排查。' }
      ]
    }
  ],
  terms: [
    { term: '文件描述符', en: 'file descriptor', def: '进程私有的小整数，指向打开文件表项，0/1/2 为标准输入输出错误。' },
    { term: '打开文件表', en: 'open file table', def: '系统级表，记录文件偏移、访问模式与引用计数，被多个 fd 共享。' },
    { term: 'v-node', en: 'v-node table', def: '记录 inode 信息（大小、权限、数据块位置）的系统级表。' },
    { term: '短计数', en: 'short count', def: 'read/write 实际处理的字节数少于请求，需要循环重试。' },
    { term: 'RIO', en: 'robust I/O', def: '教材提供的封装：rio_readn/rio_writen/rio_readlineb，自动处理短计数与缓冲。' },
    { term: 'dup2', en: 'dup2', def: '让 newfd 指向 oldfd 的打开文件表项，实现重定向，二者共享偏移。' },
    { term: '重定向', en: 'redirection', def: '把标准输入输出改接到文件或管道，靠 dup2 实现。' },
    { term: 'inode', en: 'index node', def: '文件系统里描述一个文件的元数据结构，硬链接共享同一 inode。' },
    { term: '硬链接 / 符号链接', en: 'hard link / symlink', def: '同一 inode 的多个名字 / 指向路径的小文件。' },
    { term: '行缓冲 / 全缓冲', en: 'line / full buffering', def: '终端通常行缓冲，文件通常全缓冲（4 KB 或 8 KB），决定何时真正写内核。' }
  ],
  takeaway: [
    'Unix 用 fd 统一了文件、终端、管道、套接字。',
    'read/write 都可能短计数，必须循环；网络编程尤其如此。',
    '三层结构（fd 表 / 打开文件表 / v-node）解释了共享与重定向。',
    'dup2 不复制数据，只改指向；重定向因此极其廉价。',
    'stdio 的缓冲在 fork、信号、多路复用场景下都会咬人。'
  ],
  quiz: [
    {
      q: '一个进程刚启动，fd 0、1、2 分别是什么？',
      opts: ['三个空闲描述符', '标准输入、标准输出、标准错误', '当前目录、可执行文件、日志', '由程序自行指定'],
      a: 1,
      exp: 'shell 在 execve 之前就把 0/1/2 挂到了终端（或重定向的文件）上，所以程序一启动就能直接读写它们。'
    },
    {
      q: '`dup2(3, 1)` 之后，下列哪项正确？',
      opts: ['fd 1 被关闭，程序无法输出', 'fd 1 与 fd 3 指向同一个打开文件表项，共享偏移', 'fd 3 变成 fd 1 的副本，偏移独立', '创建了一个新文件'],
      a: 1,
      exp: 'dup2 关闭 newfd 原指向，让它复制 oldfd 的指向。共享的是「打开文件表项」，因此也共享文件偏移与状态标志。'
    },
    {
      q: '为什么 `write` 可能只写了 3 个字节（请求 10 个）？',
      opts: ['因为 write 有 bug', '因为内核缓冲区满、被信号打断或设备限制，属于正常的短计数', '因为文件已满', '因为 fd 无效'],
      a: 1,
      exp: '短计数是正常现象，尤其在套接字与终端上。正确做法是循环写入剩余部分，或使用 rio_writen。'
    },
    {
      q: '`fork` 后父子进程对同一个 fd 的读操作会怎样？',
      opts: ['各读到完整的一份数据', '共享文件偏移，读到的内容被分掉', '子进程的读会失败', '偏移各自独立'],
      a: 1,
      exp: 'fd 表被复制，但表项指向同一个打开文件表项，偏移只有一份。所以父子会「抢」同一份数据。需要各读一份时应在 fork 后各自 open。'
    },
    {
      q: '`printf("hello"); fork();` 输出到文件时可能打印两次，原因是？',
      opts: ['fork 复制了 stdio 的用户态缓冲区', '文件被打开了两次', 'printf 本身有 bug', '子进程重新执行了 main'],
      a: 0,
      exp: '输出到文件时是全缓冲，"hello" 还留在用户态缓冲区里；fork 复制了这块缓冲区，父子退出时各 flush 一次。在 fork 前 fflush 即可避免。'
    },
    {
      q: '事件驱动服务器为什么倾向用 RIO 而不是 stdio？',
      opts: ['RIO 更快', 'stdio 可能预读数据，导致 select/epoll 等不到可读事件', 'stdio 不支持二进制', 'RIO 支持多线程'],
      a: 1,
      exp: 'stdio 会一次读入一大块到用户缓冲区，内核缓冲区随之变空，select 就不再报告可读；数据实际躺在用户态缓冲区里。'
    }
  ]
});
