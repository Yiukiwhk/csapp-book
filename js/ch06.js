window.CHAPTERS = window.CHAPTERS || [];
window.CHAPTERS.push({
  id: 'ch06', num: 6,
  title: '异常控制流',
  subtitle: '异常、进程、信号与非局部跳转',
  minutes: 60,
  tags: ['异常', '进程', 'fork', 'execve', '信号', 'waitpid', 'setjmp'],
  lead: '到目前为止，程序都是「从上到下」执行的。但真实系统里，控制流会被突然打断：键盘按下、除零、缺页、子进程退出。这些统称**异常控制流**（ECF），是操作系统得以存在的机制基础。本章从 CPU 的异常表讲到 shell 如何启动一个程序，再看信号为什么是并发编程里最容易出错的部分。',
  objectives: [
    '区分中断、陷阱、故障、终止四类异常，并各举一例',
    '解释 fork 为什么「调用一次、返回两次」，画出进程树',
    '说明 execve 做了什么、为什么它不创建新进程',
    '写出正确的信号处理函数，解释信号为什么会丢失'
  ],
  demo: [
    {
      title: 'fork：进程树如何分叉',
      mount: function (el) {
        var nodes = [], seq = 0;
        function newNode(parent) {
          seq++;
          var n = { id: seq, pid: 1000 + seq, parent: parent, kids: [] };
          nodes.push(n);
          if (parent) parent.kids.push(n);
          return n;
        }
        var root = newNode(null);

        el.innerHTML = '<p class="demo-desc">每个圆点是一个进程。点「fork」让某个进程分叉；子进程会得到独立的地址空间，但和父进程共享打开的文件。</p>'
          + '<div class="row"><button class="btn primary" data-act="all">所有进程各 fork 一次</button>'
          + '<button class="btn" data-act="print">每个进程 printf 一次</button>'
          + '<button class="btn" data-act="reset">重置</button>'
          + '<span class="chip" data-count>1 个进程</span></div>'
          + '<div style="display:flex;gap:16px;flex-wrap:wrap;margin-top:12px">'
          + '<div style="flex:1 1 300px;min-width:250px" data-tree></div>'
          + '<div style="flex:1 1 200px;min-width:190px"><div class="dim" style="font-size:11px;margin-bottom:4px">标准输出</div>'
          + '<div data-log style="font-family:ui-monospace,Consolas,monospace;font-size:11.5px;background:#fbfaf6;border:1px solid #e8e5da;border-radius:7px;padding:9px;height:150px;overflow:auto;line-height:1.7"></div></div></div>'
          + '<p class="demo-note" data-msg></p>';

        function renderTree() {
          function render(n, depth) {
            var isRoot = !n.parent;
            var h = '<div class="tnode"><span class="leaf' + (isRoot ? ' root' : '') + '">'
              + '<span>' + (isRoot ? '父' : '子') + '</span><span class="pid">pid ' + n.pid + '</span></span>'
              + '<button class="btn sm" data-fork="' + n.id + '">fork</button></div>';
            if (n.kids.length) h += '<div class="tkid">' + n.kids.map(function (k) { return render(k, depth + 1); }).join('') + '</div>';
            return h;
          }
          el.querySelector('[data-tree]').innerHTML = '<div class="tree">' + render(root, 0) + '</div>';
          el.querySelector('[data-count]').textContent = nodes.length + ' 个进程';
        }
        function log(s) {
          var d = el.querySelector('[data-log]');
          d.innerHTML += s + '<br>';
          d.scrollTop = d.scrollHeight;
        }
        function msg(s) { el.querySelector('[data-msg]').textContent = s; }

        el.addEventListener('click', function (e) {
          var f = e.target.closest('[data-fork]');
          if (f) {
            var n = nodes.filter(function (x) { return x.id === +f.getAttribute('data-fork'); })[0];
            var c = newNode(n);
            log('pid ' + n.pid + ' fork() → 父进程返回 ' + c.pid + '，子进程返回 0');
            renderTree();
            msg('fork 在父进程中返回子进程 pid，在子进程中返回 0。父子各自从 fork 之后继续执行同一段代码——这就是「调用一次、返回两次」。');
            return;
          }
          var b = e.target.closest('[data-act]');
          if (!b) return;
          var a = b.getAttribute('data-act');
          if (a === 'all') {
            var snapshot = nodes.slice();
            snapshot.forEach(function (n) { newNode(n); });
            log('全部 ' + snapshot.length + ' 个进程各执行一次 fork() → 现在有 ' + nodes.length + ' 个进程');
            renderTree();
            msg('每 fork 一次，进程数翻倍。循环执行 k 次 fork，就会产生 2^k 个进程——这是 shell 里 `for i in 1 2 3; do ... & done` 的底层行为。');
          } else if (a === 'print') {
            log('--- 每个进程执行 printf("hello\\n") ---');
            nodes.forEach(function (n) { log('hello from pid ' + n.pid); });
            msg('每个进程都有自己的一份数据副本，所以每个进程都打印一次。注意：若输出到文件，stdio 缓冲区也会被 fork 复制，可能出现重复输出。');
          } else if (a === 'reset') {
            nodes = []; seq = 0; root = newNode(null);
            el.querySelector('[data-log]').innerHTML = '';
            renderTree(); msg('重置为一个进程。');
          }
        });
        renderTree();
        msg('当前只有一个进程。点任意「fork」开始分叉。');
      }
    }
  ],
  sections: [
    {
      id: 'exceptions', title: '异常：控制流的硬件级转移',
      blocks: [
        { t: 'p', html: '**异常**（exception）是控制流的一种突变，由处理器在执行指令时检测到某个事件而触发。它把控制权从用户程序转移给内核，内核处理完再决定回到哪里。' },
        { t: 'p', html: '处理器用一张**异常表**（exception table）来跳转：表项 i 存放异常 i 的处理程序地址，异常号由硬件压入栈或通过寄存器传递。这与 `call` 的机制类似，但目标由异常号决定，且会切到内核态。' },
        { t: 'table', head: ['类别', '原因', '返回行为', '例子'], rows: [
          ['中断', '来自外部 I/O 设备的信号', '回到下一条指令', '定时器、网卡收包、Ctrl-C'],
          ['陷阱', '有意的、程序主动触发', '回到下一条指令', '系统调用、断点 int3'],
          ['故障', '可恢复的错误', '重新执行当前指令', '缺页、除零（部分可恢复）'],
          ['终止', '不可恢复的严重错误', '不返回', '硬件校验错、abort']
        ] },
        { t: 'p', html: '注意「故障」的返回行为：它重新执行**当前**指令。缺页就是最典型的例子——内核把页面调入后，让 CPU 重新执行那条访存指令，程序完全感知不到（除了变慢）。如果故障无法修复（比如访问了非法地址），内核会把它升级为终止，于是进程收到 SIGSEGV。' },
        { t: 'fig', svg: '<svg viewBox="0 0 660 150" width="660" role="img" aria-label="异常控制流">'
          + '<text x="14" y="20" font-size="11" fill="#4b5560">正常控制流</text>'
          + '<line x1="14" y1="40" x2="240" y2="40" stroke="#9fb0c0" stroke-width="1.4" marker-end="url(#a6)"/>'
          + '<text x="14" y="34" font-size="10" fill="#8b8477" font-family="ui-monospace,Consolas,monospace">I₁</text>'
          + '<text x="104" y="34" font-size="10" fill="#8b8477" font-family="ui-monospace,Consolas,monospace">I₂</text>'
          + '<text x="196" y="34" font-size="10" fill="#8b8477" font-family="ui-monospace,Consolas,monospace">I₃</text>'
          + '<text x="14" y="84" font-size="11" fill="#4b5560">发生异常时</text>'
          + '<line x1="14" y1="106" x2="120" y2="106" stroke="#9fb0c0" stroke-width="1.4" marker-end="url(#a6)"/>'
          + '<text x="104" y="100" font-size="10" fill="#8b8477" font-family="ui-monospace,Consolas,monospace">I₂</text>'
          + '<path d="M128 106 q40 -54 96 -54" fill="none" stroke="#b8553f" stroke-width="1.4" marker-end="url(#a6r)"/>'
          + '<rect x="240" y="28" width="150" height="36" rx="6" fill="#fbeeea" stroke="#e3bdb3"/>'
          + '<text x="315" y="51" font-size="11.5" fill="#a2382a" text-anchor="middle">异常处理程序（内核）</text>'
          + '<path d="M390 46 q40 26 8 52" fill="none" stroke="#2f7d63" stroke-width="1.4" marker-end="url(#a6g)"/>'
          + '<text x="410" y="80" font-size="10.5" fill="#1f6b50">返回 I₃（中断/陷阱）</text>'
          + '<text x="410" y="96" font-size="10.5" fill="#1f6b50">或重新执行 I₂（故障）</text>'
          + '<defs><marker id="a6" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7 z" fill="#9fb0c0"/></marker>'
          + '<marker id="a6r" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7 z" fill="#b8553f"/></marker>'
          + '<marker id="a6g" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7 z" fill="#2f7d63"/></marker></defs>'
          + '<text x="14" y="138" font-size="10.5" fill="#79818c">无论哪种情况，处理器都会从用户态切到内核态，处理完再通过 iret 返回。</text>'
          + '</svg>' },
        { t: 'note', kind: 'link', title: '缺页是第 7 章的主角', html: '「故障 → 修复 → 重新执行」这个模式，在虚拟内存里被用到极致：每次访问未映射的页面都会触发缺页故障，内核载入页面后重新执行指令。第 7 章会完整走一遍这个流程。' }
      ]
    },
    {
      id: 'processes', title: '进程：控制流的容器',
      blocks: [
        { t: 'p', html: '**进程**（process）是操作系统对一个正在运行的程序实例的抽象。它给程序提供两样东西：一个**独立的逻辑控制流**（好像 CPU 只为你服务），以及一个**私有的地址空间**（好像内存只归你用）。' },
        { t: 'p', html: '进程之间切换叫**上下文切换**（context switch）：内核保存当前进程的寄存器、PC、栈指针等到 PCB，再恢复另一个进程的现场。这一切发生在内核态，用户程序完全感知不到，只觉得时间在流逝。' },
        { t: 'table', head: ['状态', '含义', '转换'], rows: [
          ['运行', '正在 CPU 上执行', '时间片用完 → 就绪；等待 I/O → 阻塞'],
          ['就绪', '可运行但没轮到 CPU', '被调度 → 运行'],
          ['阻塞', '等待某个事件（I/O、信号、子进程）', '事件发生 → 就绪'],
          ['终止', '已退出，等待父进程回收', '父进程 wait → 彻底消失']
        ] },
        { t: 'p', html: '每个进程有唯一的 **PID**，还有父进程 PPID。内核维护一张进程表，`ps`、`top`、`/proc` 都是这张表的视图。' },
        { t: 'note', kind: 'key', title: '两个关键抽象', html: '① **逻辑控制流**：每个进程都以为自己独占 CPU；② **私有地址空间**：每个进程都以为自己独占内存。这两条「幻觉」由内核 + 硬件（MMU、定时器）共同维持，也是第 7 章虚拟内存要解释的东西。' }
      ]
    },
    {
      id: 'fork', title: 'fork、execve 与 waitpid',
      blocks: [
        { t: 'p', html: 'Unix 创建进程的唯一方式是 `fork`。它复制当前进程，产生一个几乎完全相同的子进程。**关键点：fork 调用一次，返回两次**——在父进程中返回子进程的 PID，在子进程中返回 0。所以后面的代码会被两个进程各执行一遍。' },
        { t: 'code', lang: 'c', title: '最经典的 fork 示例', code: String.raw`#include <stdio.h>
#include <unistd.h>
#include <sys/wait.h>

int main() {
    pid_t pid = fork();
    if (pid == 0) {
        printf("child: pid=%d, ppid=%d\n", getpid(), getppid());
        _exit(0);                 // 子进程退出
    }
    int status;
    waitpid(pid, &status, 0);     // 父进程等待并回收
    printf("parent: child %d exited with %d\n", pid, WEXITSTATUS(status));
    return 0;
}` },
        { t: 'p', html: '`fork` 之后父子进程拥有**独立的地址空间**（现代实现用写时复制，只在写入时才真正复制页面），但**共享打开的文件描述符**——它们指向同一个打开文件表项，因此**共享文件偏移**。这是一个经常被忽略、又极易导致 bug 的细节。' },
        { t: 'p', html: '`execve(path, argv, envp)` 在当前进程的上下文里加载并运行一个新程序：替换代码段、数据段、堆和栈，但保留 PID 与打开的文件描述符。如果成功，它**永不返回**；失败才返回 −1。' },
        { t: 'p', html: '所以 shell 执行一条命令的流程是：`fork` 出子进程 → 子进程 `execve` 目标程序 → 父进程 `waitpid` 等待。这个「fork + exec」组合是 Unix 进程模型的核心。' },
        { t: 'code', lang: 'c', title: 'shell 的主循环（简化）', code: String.raw`while (1) {
    printf("> ");
    fgets(cmd, sizeof cmd, stdin);
    if (builtin(cmd)) continue;        // cd 之类必须由 shell 自己执行

    pid_t pid = fork();
    if (pid == 0) {                    // 子进程
        execve(argv[0], argv, environ);
        perror("execve");              // 只有失败才会到这里
        _exit(127);
    }
    waitpid(pid, NULL, 0);             // 前台作业：等它结束
}` },
        { t: 'demo', i: 0 },
        { t: 'note', kind: 'warn', title: '两个常见错误', html: '① 忘记 `wait` 会留下**僵尸进程**（zombie，已退出但 PCB 未回收）；② 父进程先退出会让子进程变成**孤儿**，被 init/systemd 收养。写服务器时这两个问题都会真实出现。' }
      ]
    },
    {
      id: 'signals', title: '信号：软件层面的异步通知',
      blocks: [
        { t: 'p', html: '**信号**是内核（或其他进程）发给进程的一条短消息，用来通知某个事件发生。它像「软件中断」：进程收到信号后，要么执行默认动作（终止、忽略、停止），要么执行注册的处理函数。' },
        { t: 'table', head: ['信号', '默认动作', '典型触发'], rows: [
          ['SIGINT (2)', '终止', 'Ctrl-C'],
          ['SIGKILL (9)', '终止（不可捕获）', 'kill -9'],
          ['SIGSEGV (11)', '终止 + core', '非法内存访问'],
          ['SIGCHLD (17)', '忽略', '子进程停止或终止'],
          ['SIGALRM (14)', '终止', 'alarm() 定时到期'],
          ['SIGPIPE (13)', '终止', '向已关闭的管道写数据']
        ] },
        { t: 'p', html: '信号有两个重要特性：**不排队**（同种信号在未处理期间再来一次会被合并，只记一个 pending 位）、**可阻塞**（用 `sigprocmask` 暂时屏蔽，解除后再递送）。所以「发 10 个 SIGCHLD，处理函数只运行 1 次」是完全正常的——处理函数必须用循环把所有已退出的子进程都回收。' },
        { t: 'code', lang: 'c', title: '正确的 SIGCHLD 处理', code: String.raw`volatile sig_atomic_t child_count = 0;

void handler(int sig) {
    int olderrno = errno;          // 保存 errno，处理函数可能改它
    pid_t pid;
    while ((pid = waitpid(-1, NULL, WNOHANG)) > 0)
        child_count++;             // 必须循环：一次信号可能对应多个退出
    errno = olderrno;
}

int main() {
    struct sigaction sa;
    sa.sa_handler = handler;
    sigemptyset(&sa.sa_mask);
    sa.sa_flags = SA_RESTART;      // 让被中断的系统调用自动重启
    sigaction(SIGCHLD, &sa, NULL);
    ...
}` },
        { t: 'p', html: '信号处理函数是**异步**运行的：它可能在任意两条指令之间插入执行。因此有三条铁律：只能调用**异步信号安全**的函数（`write`、`waitpid` 可以，`printf`、`malloc` 不行）；必须保存并恢复 `errno`；访问共享数据要用 `volatile sig_atomic_t` 或阻塞信号保护。' },
        { t: 'note', kind: 'key', title: 'SA_RESTART 与 EINTR', html: '当信号处理函数返回时，被中断的慢速系统调用（如 `read`）可能返回 −1 并置 `errno = EINTR`。设置 `SA_RESTART` 可以让内核自动重启它。写健壮的代码时两者都要处理：要么设标志，要么在循环里判断 EINTR 重试。' }
      ]
    },
    {
      id: 'longjmp', title: '非局部跳转',
      blocks: [
        { t: 'p', html: '`setjmp/longjmp` 允许从深层嵌套（或信号处理函数）直接跳回之前的某个位置，跳过所有中间栈帧。`setjmp(env)` 保存当前寄存器与栈指针并返回 0；`longjmp(env, v)` 恢复现场，让 `setjmp` 看起来「又返回了一次」，返回值是 `v`。' },
        { t: 'code', lang: 'c', title: '从信号处理函数跳回主循环', code: String.raw`sigjmp_buf env;

void sigint_handler(int sig) {
    siglongjmp(env, 1);          // 直接跳回主循环
}

int main() {
    struct sigaction sa = {.sa_handler = sigint_handler};
    sigemptyset(&sa.sa_mask);
    sigaction(SIGINT, &sa, NULL);

    if (sigsetjmp(env, 1) == 0) {
        // 正常进入：执行可能被中断的工作
        while (1) { /* ... */ }
    } else {
        printf("interrupted, cleaning up\n");   // 从中断处恢复
    }
}` },
        { t: 'p', html: '`longjmp` 的危险在于它会跳过栈帧的清理：局部变量的析构、锁的释放、缓冲区的 flush 都不会发生。这也是 C++ 里更推荐异常（会正确展开栈）的原因。在 C 中使用时，必须自己保证资源一致性。' },
        { t: 'note', kind: 'warn', title: 'volatile 与 longjmp', html: '被 `longjmp` 跳过的函数里，若局部变量在 `setjmp` 之后被修改，且没有声明为 `volatile`，恢复后它的值可能是**未定义**的（因为可能被放在寄存器里）。编译器对 `setjmp` 有特殊处理，但你自己写的变量必须加 `volatile`。' }
      ]
    }
  ],
  terms: [
    { term: '异常', en: 'exception', def: '处理器检测到事件后把控制权转给内核，分为中断、陷阱、故障、终止四类。' },
    { term: '异常表', en: 'exception table', def: '以异常号为索引的跳转表，存放各异常处理程序的入口地址。' },
    { term: '系统调用', en: 'system call', def: '用户程序通过陷阱指令主动进入内核请求服务，如 read、fork、execve。' },
    { term: '进程', en: 'process', def: '运行中程序的实例，拥有独立的逻辑控制流与私有地址空间。' },
    { term: '上下文切换', en: 'context switch', def: '内核保存当前进程现场、恢复另一进程现场的过程。' },
    { term: 'fork', en: 'fork', def: '复制当前进程创建子进程，父进程返回子 pid、子进程返回 0。' },
    { term: 'execve', en: 'execve', def: '在当前进程内加载新程序，替换地址空间但保留 pid 与打开的文件。' },
    { term: '僵尸进程', en: 'zombie', def: '已终止但父进程尚未 wait 回收的进程，占用 PCB。' },
    { term: '信号', en: 'signal', def: '内核或进程发出的异步通知，不排队，可阻塞，处理函数必须可重入。' },
    { term: '异步信号安全', en: 'async-signal-safe', def: '可在信号处理函数中安全调用的函数（如 write、waitpid），不含全局状态。' },
    { term: 'EINTR', en: 'interrupted system call', def: '慢速系统调用被信号打断时返回的错误码，需重试或设 SA_RESTART。' },
    { term: '非局部跳转', en: 'nonlocal jump', def: 'setjmp/longjmp 直接恢复保存的上下文，跳过中间栈帧。' }
  ],
  takeaway: [
    '异常是硬件级的控制流转移，故障会重新执行出错指令。',
    '进程 = 独立控制流 + 私有地址空间 + 上下文。',
    'fork 复制地址空间但共享文件偏移；execve 换程序不换进程。',
    '信号不排队、可丢失，处理函数必须循环回收并只调用异步信号安全函数。',
    'longjmp 跳过栈帧，资源清理要自己负责。'
  ],
  quiz: [
    {
      q: '缺页（page fault）属于哪类异常？它的返回行为是？',
      opts: ['陷阱，返回下一条指令', '故障，重新执行当前指令', '终止，不返回', '中断，返回下一条指令'],
      a: 1,
      exp: '缺页是故障：内核把页面调入、更新页表后，让 CPU 重新执行那条访存指令。程序对此完全无感，只是变慢。'
    },
    {
      q: '`pid_t pid = fork();` 在两个进程中分别返回什么？',
      opts: ['都返回子进程 pid', '父进程返回子进程 pid，子进程返回 0', '父进程返回 0，子进程返回自己的 pid', '都返回 0'],
      a: 1,
      exp: '这是区分父子进程的唯一手段：父进程得到子进程 PID 以便 wait，子进程得到 0。失败时父进程返回 −1。'
    },
    {
      q: '执行 3 次 `fork()`（每次都成功）后，共有多少个进程？',
      opts: ['3', '4', '8', '16'],
      a: 2,
      exp: '每 fork 一次进程数翻倍：1 → 2 → 4 → 8。注意实际程序中若只在父进程分支里继续 fork，数量会不同。'
    },
    {
      q: '为什么信号处理函数里不能调用 `printf`？',
      opts: ['因为 printf 太慢', '因为 printf 不是异步信号安全的，内部有缓冲区锁，可能死锁或破坏状态', '因为 printf 会阻塞信号', '因为标准输出被重定向了'],
      a: 1,
      exp: 'printf 使用 stdio 的全局缓冲区与锁，若主程序正在使用它时被信号打断，处理函数再次进入会导致死锁或数据损坏。应使用 write。'
    },
    {
      q: '`execve` 执行成功后，下列哪项**不会**改变？',
      opts: ['代码段', '数据段', '进程 PID', '栈的内容'],
      a: 2,
      exp: 'execve 在当前进程内替换程序映像：代码、数据、堆、栈全部重建，但 PID、父进程关系、打开的文件描述符保持不变。'
    },
    {
      q: '子进程退出后，父进程没有调用 wait，会发生什么？',
      opts: ['子进程变成孤儿', '子进程变成僵尸，PCB 一直保留', '子进程被内核立即销毁', '父进程被终止'],
      a: 1,
      exp: '子进程已终止但退出状态未被读取，内核保留其 PCB 与退出码，形成僵尸进程。父进程退出或调用 wait 后才会被回收。'
    }
  ]
});
