window.CHAPTERS = window.CHAPTERS || [];
window.CHAPTERS.push({
  id: 'ch10', num: 10,
  title: '并发编程',
  subtitle: '线程、竞态、信号量与死锁',
  minutes: 65,
  tags: ['线程', '竞态', '互斥', '信号量', '生产者消费者', '死锁'],
  lead: '一台机器上同时发生很多事：多个进程、多个线程、多个网络连接。并发让程序更快，也让错误变得难以复现——同一份代码跑一万次都对，第一万零一次崩了。本章用「进度图」把这种不确定性画出来，再用信号量把它关进笼子。',
  objectives: [
    '比较进程、线程、事件驱动三种并发模型的取舍',
    '用进度图解释竞态条件，指出不安全区域',
    '用信号量实现互斥与生产者-消费者，说明 P/V 的正确顺序',
    '识别死锁的四个必要条件，并用锁序避免它'
  ],
  demo: [
    {
      title: '进度图：两个线程的赛跑',
      mount: function (el) {
        var pos, reg, cnt, finished;
        function reset() {
          pos = { 1: 0, 2: 0 }; reg = { 1: 0, 2: 0 }; cnt = 0; finished = false;
        }
        el.innerHTML = '<p class="demo-desc">两个线程各自执行 <code class="inl">cnt++</code>（load / update / store 三步）。让它们交错执行，看计数器的最终值。</p>'
          + '<div class="row"><button class="btn primary" data-t="1">T1 执行一步</button>'
          + '<button class="btn primary" data-t="2">T2 执行一步</button>'
          + '<button class="btn" data-act="reset">重置</button>'
          + '<label class="field" style="margin-left:auto"><input type="checkbox" data-lock> 加信号量互斥</label></div>'
          + '<div style="display:flex;gap:18px;flex-wrap:wrap;margin-top:12px;align-items:flex-start">'
          + '<div><div class="pg-grid" data-grid></div>'
          + '<div class="legend"><span><i style="background:#eaf1f8"></i>已走路径</span><span><i style="background:#fbeeea"></i>不安全区域</span><span><i style="background:#1f4e79"></i>当前位置</span></div></div>'
          + '<div style="flex:1 1 210px;min-width:200px">'
          + '<div class="stat-grid" style="grid-template-columns:1fr 1fr;margin:0">'
          + '<div class="stat"><div class="st-l">cnt</div><div class="st-v" data-cnt>0</div></div>'
          + '<div class="stat"><div class="st-l">期望</div><div class="st-v">2</div></div>'
          + '<div class="stat"><div class="st-l">T1 寄存器</div><div class="st-v" data-r1>—</div></div>'
          + '<div class="stat"><div class="st-l">T2 寄存器</div><div class="st-v" data-r2>—</div></div></div>'
          + '<p class="demo-note" data-msg style="min-height:70px"></p></div></div>';

        function unsafe(a, b) { return a >= 1 && a <= 2 && b >= 1 && b <= 2; }

        function render() {
          var g = '';
          for (var y = 3; y >= 0; y--) {
            for (var x = 0; x <= 3; x++) {
              var cls = 'pg-cell';
              if (unsafe(x, y)) cls += ' unsafe';
              if (x === pos[1] && y === pos[2]) cls += ' cur';
              g += '<div class="' + cls + '">' + x + ',' + y + '</div>';
            }
          }
          el.querySelector('[data-grid]').innerHTML = g;
          el.querySelector('[data-cnt]').textContent = cnt;
          el.querySelector('[data-r1]').textContent = pos[1] ? reg[1] : '—';
          el.querySelector('[data-r2]').textContent = pos[2] ? reg[2] : '—';
          if (pos[1] === 3 && pos[2] === 3) {
            el.querySelector('[data-msg]').textContent = cnt === 2
              ? '✓ 最终 cnt = 2，结果正确。'
              : '✗ 最终 cnt = ' + cnt + '，正确值应为 2。两个线程都读到了旧值，其中一次自增被覆盖了——这就是竞态条件。';
          }
        }
        function step(t) {
          if (pos[t] >= 3) return;
          var other = t === 1 ? 2 : 1;
          var np = pos[t] + 1;
          var lock = el.querySelector('[data-lock]').checked;
          if (lock && unsafe(t === 1 ? np : pos[1], t === 2 ? np : pos[2])) {
            el.querySelector('[data-msg]').textContent = '⛔ 进入不安全区域被信号量拦住了：T' + other + ' 还在临界区里，T' + t + ' 必须等待。';
            return;
          }
          var ins = pos[t];   // 0=L 1=U 2=S
          if (ins === 0) { reg[t] = cnt; el.querySelector('[data-msg]').textContent = 'T' + t + ': load —— 把 cnt(' + cnt + ') 读进自己的寄存器。'; }
          if (ins === 1) { reg[t] = reg[t] + 1; el.querySelector('[data-msg]').textContent = 'T' + t + ': update —— 寄存器加 1，得到 ' + reg[t] + '（还没写回内存）。'; }
          if (ins === 2) { cnt = reg[t]; el.querySelector('[data-msg]').textContent = 'T' + t + ': store —— 把 ' + cnt + ' 写回 cnt。'; }
          pos[t] = np;
          render();
        }
        el.addEventListener('click', function (e) {
          var b = e.target.closest('[data-t]');
          if (b) { step(+b.getAttribute('data-t')); return; }
          if (e.target.closest('[data-act]')) {
            reset(); el.querySelector('[data-msg]').textContent = '已重置。试试让两个线程都先 load，再各自 store。';
            render();
          }
        });
        el.querySelector('[data-lock]').addEventListener('change', function () {
          el.querySelector('[data-msg]').textContent = this.checked
            ? '已加锁：任何线程都不能在对方处于临界区时进入，交错只有两种安全顺序。'
            : '已解锁：任意交错都允许，包括会丢失更新的那一种。';
        });
        reset(); render();
        el.querySelector('[data-msg]').textContent = '点 T1/T2 的按钮交替推进。坐标 (i,j) 表示 T1 走了 i 步、T2 走了 j 步。';
      }
    }
  ],
  sections: [
    {
      id: 'models', title: '三种并发模型',
      blocks: [
        { t: 'p', html: '让程序「同时做多件事」有三条路，它们在隔离性、开销、编程难度上各有取舍。' },
        { t: 'table', head: ['模型', '机制', '隔离性', '开销'], rows: [
          ['基于进程', 'fork 多个子进程', '强：地址空间独立', '高：每个进程一套页表、栈'],
          ['基于 I/O 多路复用', 'select/epoll 单进程事件循环', '强（单线程）', '极低，但逻辑复杂'],
          ['基于线程', 'pthread_create 多个线程', '弱：共享地址空间', '低：切换只需保存寄存器']
        ] },
        { t: 'p', html: '**线程**是「运行在进程上下文中的逻辑流」：每个线程有自己的线程 ID、栈、栈指针、程序计数器与寄存器组，但**共享代码段、数据段、堆和打开的文件**。这让线程间通信极其方便，也让错误极易传播——一个线程越界写，可以毁掉另一个线程的数据。' },
        { t: 'code', lang: 'c', title: 'POSIX 线程的基本操作', code: String.raw`#include <pthread.h>

void *worker(void *arg) {
    long id = (long)arg;
    printf("thread %ld\n", id);
    return NULL;
}

int main() {
    pthread_t tid[4];
    for (long i = 0; i < 4; i++)
        pthread_create(&tid[i], NULL, worker, (void *)i);   // 创建
    for (int i = 0; i < 4; i++)
        pthread_join(tid[i], NULL);                          // 等待结束
    return 0;
}` },
        { t: 'note', kind: 'warn', title: 'join 与 detach 二选一', html: '线程结束后若不 `join` 也不 `detach`，它的资源（栈、线程描述符）不会释放，形成「线程泄漏」。可 join 的线程必须被 join；不需要返回值的线程应设为 detached。' }
      ]
    },
    {
      id: 'races', title: '共享变量与竞态条件',
      blocks: [
        { t: 'p', html: '看这段代码：`cnt++` 看起来是一条语句，编译后却是三条指令——**load、update、store**。如果两个线程交错执行，就可能都读到旧值，然后各自加一写回，最终只增加了 1。' },
        { t: 'p', html: '这类「结果依赖于执行时序」的情形叫**竞态条件**（race condition）。它的可怕之处是不可复现：机器负载、调度策略、缓存状态都会影响交错顺序。' },
        { t: 'p', html: '**进度图**（progress graph）是分析竞态的标准工具。横轴是线程 1 的执行进度，纵轴是线程 2 的进度，每个点是一个联合状态。当两个线程都处于「已 load、未 store」时，就进入了**不安全区域**（unsafe region）——所有经过这个区域的路径都可能导致错误结果。' },
        { t: 'demo', i: 0 },
        { t: 'p', html: '互斥的基本思想是：**把不安全区域围起来**，禁止任何路径穿过它。实现方式是在临界区前后加「门」——这正是信号量做的事。' },
        { t: 'note', kind: 'key', title: '临界区', html: '临界区（critical section）是访问共享资源的代码片段。互斥要求：任意时刻至多一个线程处于临界区。它不要求顺序，也不要求公平——只要求不重叠。' }
      ]
    },
    {
      id: 'semaphores', title: '信号量：P 与 V',
      blocks: [
        { t: 'p', html: '**信号量**（semaphore）是一个非负整数 `s`，只允许两种原子操作：' },
        { t: 'ul', items: [
          '**P(s)**（`sem_wait`）：若 s > 0 则减 1 并继续；若 s = 0 则挂起等待，直到有人 V。',
          '**V(s)**（`sem_post`）：把 s 加 1，并唤醒一个等待的线程。'
        ] },
        { t: 'p', html: 'P/V 的原子性由内核或原子指令保证——这是整个机制的基石。用 `s = 1` 初始化，就得到一个**二元信号量**，也就是互斥锁：' },
        { t: 'code', lang: 'c', title: '用信号量保护临界区', code: String.raw`#include <semaphore.h>

sem_t mutex;
sem_init(&mutex, 0, 1);      // 第二个参数 0 表示线程间共享

// 线程中：
P(&mutex);                   // 进入临界区（加锁）
cnt++;                       // 临界区：访问共享变量
V(&mutex);                   // 离开临界区（解锁）

// 用计数信号量限制并发数（例如连接池大小 10）
sem_t slots;
sem_init(&slots, 0, 10);
P(&slots);   // 取一个许可，没有就等
// ... 使用资源 ...
V(&slots);   // 归还` },
        { t: 'p', html: '注意 **P 与 V 必须配对**，且要保证任何路径（包括错误返回）都会执行 V。常见 bug 是「提前 return 忘记解锁」，让锁永远不释放，整个系统挂死。' },
        { t: 'table', head: ['用途', '初值', '效果'], rows: [
          ['互斥锁', '1', '同一时刻只有一个线程进入临界区'],
          ['计数资源', 'N', '最多 N 个线程同时使用资源'],
          ['事件通知', '0', 'V 之前所有等待者都阻塞，用于「等待某件事发生」'],
          ['顺序控制', '0', '强制线程 A 的某段代码先于线程 B 执行']
        ] },
        { t: 'note', kind: 'tip', title: '不要用「忙等待」代替信号量', html: '`while (flag);` 这种自旋会白白烧掉 CPU，且在没有内存屏障时可能永远看不到变化。信号量让等待的线程睡眠，是正确且高效的做法。' }
      ]
    },
    {
      id: 'patterns', title: '经典模式：生产者-消费者与读者-写者',
      blocks: [
        { t: 'p', html: '**有界缓冲区**是最重要的并发模式：生产者放数据，消费者取数据，缓冲区满了生产者要等，空了消费者要等。它需要三个信号量：' },
        { t: 'table', head: ['信号量', '初值', '作用'], rows: [
          ['mutex', '1', '保护缓冲区本身（插入/删除的互斥）'],
          ['slots（空位数）', 'n', '生产者 P 它，消费者 V 它'],
          ['items（已有数）', '0', '消费者 P 它，生产者 V 它']
        ] },
        { t: 'fig', svg: '<svg viewBox="0 0 680 172" width="680" role="img" aria-label="有界缓冲区">'
          + '<text x="14" y="20" font-size="11" fill="#4b5560">环形缓冲区：in 指向下一个空位，out 指向下一个待取元素</text>'
          + [[30, 'a'], [90, 'b'], [150, 'c'], [210, ''], [270, ''], [330, ''], [390, ''], [450, '']].map(function (b, i) {
            var filled = i < 3;
            return '<rect x="' + b[0] + '" y="44" width="56" height="44" rx="5" fill="' + (filled ? '#e9f4ee' : '#fbfaf5') + '" stroke="' + (filled ? '#bfdccd' : '#e0dccf') + '"/>'
              + '<text x="' + (b[0] + 28) + '" y="71" font-size="13" fill="' + (filled ? '#1f6b50' : '#c8c2b3') + '" text-anchor="middle" font-family="ui-monospace,Consolas,monospace">' + (filled ? b[1] : '') + '</text>';
          }).join('')
          + '<path d="M240 100 l0 16 l-30 0" fill="none" stroke="#1f4e79" stroke-width="1.3" marker-end="url(#a10)"/>'
          + '<text x="248" y="112" font-size="10.5" fill="#1f4e79" font-family="ui-monospace,Consolas,monospace">in</text>'
          + '<path d="M60 100 l0 16 l-20 0" fill="none" stroke="#7a3b12" stroke-width="1.3" marker-end="url(#a10b)"/>'
          + '<text x="68" y="112" font-size="10.5" fill="#7a3b12" font-family="ui-monospace,Consolas,monospace">out</text>'
          + '<defs><marker id="a10" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7 z" fill="#1f4e79"/></marker>'
          + '<marker id="a10b" markerWidth="7" markerHeight="7" refX="6" refY="3.5" orient="auto"><path d="M0 0 L7 3.5 L0 7 z" fill="#7a3b12"/></marker></defs>'
          + '<text x="520" y="60" font-size="10.5" fill="#79818c">满：slots = 0，生产者阻塞</text>'
          + '<text x="520" y="78" font-size="10.5" fill="#79818c">空：items = 0，消费者阻塞</text>'
          + '<text x="14" y="146" font-size="10.5" fill="#79818c">顺序很重要：先 P(slots) 再 P(mutex)。反过来的话，生产者会在持有锁的情况下睡眠，</text>'
          + '<text x="14" y="162" font-size="10.5" fill="#79818c">消费者永远拿不到锁——这就是死锁。</text>'
          + '</svg>' },
        { t: 'code', lang: 'c', title: '生产者的正确写法', code: String.raw`void producer(item_t item) {
    P(&slots);              // ① 先等空位（可能睡眠，此时不持锁）
    P(&mutex);              // ② 再抢锁
    buf[in] = item;
    in = (in + 1) % n;
    V(&mutex);              // ③ 尽快释放锁
    V(&items);              // ④ 通知消费者：有数据了
}

void consumer() {
    P(&items);              // 等数据
    P(&mutex);
    item_t it = buf[out];
    out = (out + 1) % n;
    V(&mutex);
    V(&slots);              // 通知生产者：空出一格
}` },
        { t: 'p', html: '**读者-写者**是另一个经典问题：多个读者可以同时读，但写者必须独占。实现要点是「第一个读者加锁、最后一个读者解锁」，并让写者优先（否则写者可能饿死）。它比生产者-消费者更难写对，实际项目中往往直接用读写锁（`pthread_rwlock`）。' },
        { t: 'note', kind: 'warn', title: '死锁的四个必要条件', html: '互斥、持有并等待、不可抢占、循环等待。破坏任意一个即可避免死锁。工程上最实用的是**破坏循环等待**：给所有锁定义全局顺序，永远按同一顺序加锁。' }
      ]
    },
    {
      id: 'safety', title: '线程安全、可重入与常见陷阱',
      blocks: [
        { t: 'p', html: '一个函数被称为**线程安全**的，是指它被多个并发线程反复调用时仍能产生正确结果。按实现难度分四类：' },
        { t: 'table', head: ['类别', '做法', '例子'], rows: [
          ['不共享', '只使用栈上变量与参数', '纯计算函数'],
          ['共享但只读', '共享数据声明为 const 且初始化后不变', '全局配置表'],
          ['共享 + 同步', '用锁或信号量保护共享数据', '计数器、缓存'],
          ['线程本地存储', '为每个线程保存一份副本（`__thread`、`pthread_key`）', 'errno、随机数种子']
        ] },
        { t: 'p', html: '**可重入**（reentrant）比线程安全更强：函数不依赖任何共享状态，被中断后重新进入也不会出错。信号处理函数必须是可重入的，这也是第 6 章强调「只能用异步信号安全函数」的原因。' },
        { t: 'code', lang: 'c', title: '一个隐蔽的竞态', code: String.raw`// 错误：检查与使用分离（check-then-act）
if (cache[key] == NULL) {          // 线程 A 判断为空
    // 线程 B 在这里也判断为空，并先插入了
    cache[key] = load(key);        // A 覆盖 B 的结果，或造成泄漏
}

// 正确：把检查和修改放进同一个临界区
P(&mutex);
if (cache[key] == NULL) cache[key] = load(key);
V(&mutex);` },
        { t: 'p', html: '另外两个常被忽视的问题：**虚假共享**（false sharing）——两个线程修改同一缓存行里的不同变量，导致缓存行来回失效，性能骤降；**锁粒度过大**——把整个函数包在锁里，等于退化成串行执行。' },
        { t: 'note', kind: 'key', title: '排查并发 bug 的三条建议', html: '① 缩小临界区，只保护真正共享的数据；② 用工具（ThreadSanitizer、helgrind）在测试阶段检测数据竞争；③ 永远不要假设某个交错「不会发生」——它只是还没发生。' },
        { t: 'note', kind: 'link', title: '全书收束', html: '到这里，从比特到并发的链条闭合了：数据的编码（第 1 章）→ 指令如何操作它们（第 2 章）→ 处理器如何重叠执行（第 3 章）→ 多级存储如何遮掩延迟（第 4 章）→ 多个模块如何被拼成程序（第 5 章）→ 控制流如何被异常打断（第 6 章）→ 地址如何被虚拟化（第 7 章）→ 如何与外界交换字节（第 8 章）→ 如何跨越网络通信（第 9 章）→ 如何真正同时做这些事（第 10 章）。**系统的每一层都在为上一层提供抽象，也都在向下层泄漏自己的代价。**' }
      ]
    }
  ],
  terms: [
    { term: '线程', en: 'thread', def: '进程内的执行单元，共享地址空间，拥有独立的栈与寄存器。' },
    { term: '竞态条件', en: 'race condition', def: '结果依赖执行时序的缺陷，通常由非原子的读-改-写引起。' },
    { term: '临界区', en: 'critical section', def: '访问共享资源的代码段，需保证同一时刻至多一个线程进入。' },
    { term: '互斥', en: 'mutual exclusion', def: '保证临界区不重叠的性质，通常由锁或二元信号量实现。' },
    { term: '信号量', en: 'semaphore', def: '带原子 P/V 操作的非负整数，可实现互斥、计数与顺序控制。' },
    { term: 'P / V', en: 'sem_wait / sem_post', def: 'P 申请（可能阻塞），V 释放并唤醒等待者。' },
    { term: '进度图', en: 'progress graph', def: '以各线程进度为坐标的状态图，用于分析交错与不安全区域。' },
    { term: '有界缓冲区', en: 'bounded buffer', def: '生产者-消费者共享的固定容量队列，需 mutex + slots + items。' },
    { term: '线程安全', en: 'thread safety', def: '函数被多线程并发调用仍能产生正确结果。' },
    { term: '可重入', en: 'reentrancy', def: '不依赖共享状态，被中断后重新进入仍正确，强于线程安全。' },
    { term: '死锁', en: 'deadlock', def: '线程互相等待对方持有的资源，永久阻塞。' },
    { term: '虚假共享', en: 'false sharing', def: '不同线程修改同一缓存行的不同变量，导致缓存行反复失效。' }
  ],
  takeaway: [
    '线程共享地址空间：通信免费，隔离也免费失去。',
    'cnt++ 不是原子操作，任何「读-改-写」都需要保护。',
    '信号量既能互斥（初值 1）也能计数（初值 N），还能做顺序控制（初值 0）。',
    '生产者-消费者中先 P(资源) 再 P(锁)，顺序反了就会死锁。',
    '避免死锁最实用的办法：为所有锁规定全局顺序。'
  ],
  quiz: [
    {
      q: '两个线程各执行一次 `cnt++`（初值 0），最坏情况下 cnt 的最终值是？',
      opts: ['0', '1', '2', '不确定但不会是 1'],
      a: 1,
      exp: '若都执行 load（读到 0）、再各自 update（得 1）、再 store，最终 cnt = 1，一次自增被覆盖。这就是丢失更新。'
    },
    {
      q: '用信号量实现互斥时，初值应设为？',
      opts: ['0', '1', 'N（线程数）', '−1'],
      a: 1,
      exp: '初值 1 表示「有一个许可」。第一个线程 P 成功后进入临界区，其余线程阻塞，直到它 V 归还许可。'
    },
    {
      q: '生产者-消费者中，生产者先 P(mutex) 再 P(slots) 会有什么后果？',
      opts: ['没有影响', '缓冲区满时生产者在持锁状态下睡眠，消费者无法进入，死锁', '生产者会被唤醒两次', '消费者饥饿'],
      a: 1,
      exp: '缓冲区满时 slots=0，生产者持有 mutex 阻塞；消费者需要 mutex 才能取数据释放空间，于是双方永久等待。必须先等资源再拿锁。'
    },
    {
      q: '死锁的四个必要条件不包括？',
      opts: ['互斥', '持有并等待', '循环等待', '抢占式调度'],
      a: 3,
      exp: '四个条件是互斥、持有并等待、不可抢占、循环等待。「抢占式调度」不是死锁条件，反而有助于缓解。'
    },
    {
      q: '下列哪种做法能让函数变成线程安全？',
      opts: ['把所有变量声明为全局', '用互斥锁保护共享数据的访问', '增加 sleep 让交错更少', '把函数声明为 static'],
      a: 1,
      exp: '线程安全的核心是消除或同步共享状态。加锁是直接手段；更好的做法是减少共享（用栈变量、只读数据或线程本地存储）。'
    },
    {
      q: '事件驱动服务器相对多线程服务器的典型优势是？',
      opts: ['编程更直观', '无线程切换与栈开销，单线程可管理大量连接', '不需要处理 I/O', '天然支持多核'],
      a: 1,
      exp: 'epoll/select 让一个线程等待多个 fd，避免了上下文切换与每线程栈的内存开销；代价是逻辑状态机化，且不能有阻塞调用。'
    }
  ]
});
