window.CHAPTERS = window.CHAPTERS || [];
window.CHAPTERS.push({
  id: 'ch09', num: 9,
  title: '网络编程',
  subtitle: '套接字、echo 服务器与 HTTP',
  minutes: 55,
  tags: ['套接字', 'TCP', 'socket', 'accept', 'HTTP', '并发服务器'],
  lead: '网络编程看起来神秘，其实只是把第 8 章的「文件」换成了「套接字」：一样用 fd，一样 read/write，只是另一端在另一台机器上。本章从一个 20 行的 echo 服务器讲起，逐步加上并发与 HTTP，最后你会明白浏览器访问一个网址时，内核里发生了什么。',
  objectives: [
    '画出 socket → bind → listen → accept 的服务端流程，说明每一步的作用',
    '解释监听套接字与连接套接字的区别，以及 EOF 的产生条件',
    '用 getaddrinfo 写出协议无关的客户端',
    '说明进程、线程、事件驱动三种并发服务器的取舍'
  ],
  demo: [
    {
      title: '一次请求的完整时序',
      mount: function (el) {
        var steps = [
          { side: 'server', call: 'socket() → listenfd = 3', note: '创建一个监听套接字。此时它还没有地址，只是一条通信端点的抽象。' },
          { side: 'server', call: 'bind(3, 0.0.0.0:8080)', note: '把套接字绑定到本机所有网卡的 8080 端口。端口号必须用 htons 转成网络字节序（大端）。' },
          { side: 'server', call: 'listen(3, 1024)', note: '把主动套接字变成被动套接字，内核开始接受连接请求，backlog 是未完成握手的队列长度。' },
          { side: 'server', call: 'accept(3, ...) 阻塞', note: 'accept 阻塞等待，直到有连接到达。注意：监听套接字本身不用于传输数据。' },
          { side: 'client', call: 'socket() → fd = 3', note: '客户端也创建套接字。' },
          { side: 'client', call: 'connect(3, 服务器地址)', note: '发起 TCP 三次握手。connect 返回时连接已建立（或失败）。' },
          { side: 'server', call: 'accept 返回 connfd = 4', note: 'accept 返回一个全新的描述符，代表这条连接。listenfd 继续等待下一个连接——这是理解并发服务器的关键。' },
          { side: 'client', call: 'write(3, "hello\\n", 6)', note: '数据进入 TCP 发送缓冲区，由内核分段发送。' },
          { side: 'server', call: 'read(4, buf, 512) → 6', note: '从 connfd 读到 6 个字节。注意读的是 4 而不是 3。' },
          { side: 'server', call: 'write(4, buf, 6)', note: '原样写回，这就是 echo。' },
          { side: 'client', call: 'read(3, buf, 512) → 6', note: '读回 "hello\\n"。' },
          { side: 'client', call: 'close(3)', note: '客户端关闭，发送 FIN。' },
          { side: 'server', call: 'read(4, ...) → 0', note: '收到 EOF（read 返回 0）。服务器必须据此关闭 connfd，否则描述符泄漏。' },
          { side: 'server', call: 'close(4)', note: 'TCP 连接彻底关闭。若服务器还要服务其他客户端，accept 会继续被调用。' }
        ];
        var cur = 0;
        el.innerHTML = '<p class="demo-desc">按「下一步」走完一次 TCP 请求。左侧是客户端，右侧是服务器。</p>'
          + '<div class="row"><button class="btn primary" data-act="next">下一步 ▸</button>'
          + '<button class="btn" data-act="all">全部展开</button><button class="btn" data-act="reset">重置</button>'
          + '<span class="chip" data-prog>0 / ' + steps.length + '</span></div>'
          + '<div data-out style="margin-top:12px"></div>'
          + '<p class="demo-note" data-msg></p>';

        function render() {
          var out = steps.slice(0, cur).map(function (s, i) {
            var active = i === cur - 1;
            var isClient = s.side === 'client';
            var arrow = '<div style="flex:1;display:flex;align-items:center;gap:6px;' + (active ? 'opacity:1' : 'opacity:.78') + '">'
              + '<div style="flex:1;height:1px;background:' + (active ? '#2f6da3' : '#d8d3c6') + '"></div>'
              + '<span style="font-family:ui-monospace,Consolas,monospace;font-size:10.5px;color:' + (active ? '#1f4e79' : '#8b8477') + ';white-space:nowrap">'
              + (isClient ? '客户端 → 服务器' : '服务器 → 客户端') + '</span>'
              + '<div style="flex:1;height:1px;background:' + (active ? '#2f6da3' : '#d8d3c6') + '"></div></div>';
            return '<div style="padding:5px 0;border-bottom:1px solid #f0ede4">'
              + '<div style="display:flex;align-items:center;gap:8px">'
              + '<div style="flex:0 0 116px;font-size:10.5px;color:' + (isClient ? '#2f7d63' : '#1f4e79') + ';font-weight:600;text-align:right">'
              + (isClient ? '客户端' : '服务器') + '</div>'
              + arrow
              + '<div style="flex:0 0 116px"></div></div>'
              + '<div style="font-family:ui-monospace,Consolas,monospace;font-size:11.5px;color:#2c2f36;margin:2px 0 1px 124px">' + s.call + '</div>'
              + '<div style="font-size:11.8px;color:#79818c;margin-left:124px;line-height:1.55">' + s.note + '</div></div>';
          }).join('');
          el.querySelector('[data-out]').innerHTML = out || '<div class="dim" style="font-size:12.5px">还没有任何调用。服务器先启动。</div>';
          el.querySelector('[data-prog]').textContent = cur + ' / ' + steps.length;
          el.querySelector('[data-msg]').textContent = cur ? steps[cur - 1].note : '点「下一步」开始。';
        }
        el.addEventListener('click', function (e) {
          var b = e.target.closest('[data-act]'); if (!b) return;
          var a = b.getAttribute('data-act');
          if (a === 'next' && cur < steps.length) cur++;
          if (a === 'all') cur = steps.length;
          if (a === 'reset') cur = 0;
          render();
        });
        render();
      }
    }
  ],
  sections: [
    {
      id: 'model', title: '客户端-服务器模型与套接字地址',
      blocks: [
        { t: 'p', html: '网络应用都由**客户端**与**服务器**构成：客户端发起请求，服务器被动等待并响应。一次连接由四元组唯一确定：`(客户端 IP, 客户端端口, 服务器 IP, 服务器端口)`。' },
        { t: 'p', html: '**套接字**（socket）是通信的端点，在 Unix 里就是一个文件描述符。读写套接字与读写文件几乎一样，区别在于：套接字是双向的、有连接状态、可能短计数、对端可能随时消失。' },
        { t: 'p', html: '套接字地址用 `sockaddr_in` 表示，包含地址族、端口、IP。**端口与 IP 必须用网络字节序（大端）**，所以要用 `htons`/`htonl` 转换；IP 地址用 `inet_pton` 从点分十进制转成二进制。' },
        { t: 'code', lang: 'c', title: '填一个套接字地址', code: String.raw`struct sockaddr_in addr;
memset(&addr, 0, sizeof addr);
addr.sin_family = AF_INET;              // IPv4
addr.sin_port = htons(8080);            // 端口转网络字节序
inet_pton(AF_INET, "127.0.0.1", &addr.sin_addr);  // 文本 → 二进制

// 服务端常写 INADDR_ANY：监听本机所有网卡
addr.sin_addr.s_addr = htonl(INADDR_ANY);` },
        { t: 'note', kind: 'key', title: '推荐的写法：getaddrinfo', html: '手写 `sockaddr_in` 只能处理 IPv4。生产代码应使用 `getaddrinfo(host, port, &hints, &res)`：它同时支持 IPv4/IPv6、自动完成 DNS 解析与地址填充，返回一个链表让你逐个尝试。' }
      ]
    },
    {
      id: 'api', title: '套接字 API 与 echo 服务器',
      blocks: [
        { t: 'p', html: '服务端的四步曲是 **socket → bind → listen → accept**。其中最容易混淆的是：`listen` 之后的套接字只负责「接客」，真正传输数据的是 `accept` 返回的**新**描述符。' },
        { t: 'table', head: ['调用', '作用', '常见错误'], rows: [
          ['socket(AF_INET, SOCK_STREAM, 0)', '创建端点', '忘记检查返回值 −1'],
          ['bind(fd, addr, len)', '绑定地址与端口', '端口被占用（EADDRINUSE），需 SO_REUSEADDR'],
          ['listen(fd, backlog)', '转为被动，排队等待', 'backlog 太小导致连接被拒'],
          ['accept(fd, &addr, &len)', '取出一个已完成连接', '忽略返回的新 fd，误用监听 fd'],
          ['connect(fd, addr, len)', '客户端发起连接', '未处理超时与失败重试'],
          ['close(fd)', '关闭连接', '忘记关闭 connfd 导致 fd 泄漏']
        ] },
        { t: 'code', lang: 'c', title: '最小的 echo 服务器（一次一个客户端）', code: String.raw`#include "csapp.h"

int main() {
    int listenfd, connfd;
    socklen_t clientlen;
    struct sockaddr_storage clientaddr;
    char buf[MAXLINE];
    rio_t rio;

    listenfd = Open_listenfd("8080");     // socket + bind + listen 的封装
    while (1) {
        clientlen = sizeof(clientaddr);
        connfd = Accept(listenfd, (SA *)&clientaddr, &clientlen);
        rio_readinitb(&rio, connfd);
        while (rio_readlineb(&rio, buf, MAXLINE) > 0)   // 读到 EOF 为止
            rio_writen(connfd, buf, strlen(buf));
        Close(connfd);                     // 必须关，否则描述符泄漏
    }
}` },
        { t: 'p', html: '`rio_readlineb` 返回 0 表示对端关闭了连接（EOF）。TCP 是**字节流**，没有消息边界：一次 `read` 可能只拿到半个请求，也可能拿到两个请求粘在一起。所以协议必须自己定义边界——按行（HTTP 头）、按长度（Content-Length）、或按特殊终止符。' },
        { t: 'note', kind: 'warn', title: 'SIGPIPE 会杀死你的服务器', html: '向一个已被对端关闭的套接字写数据，内核会发 `SIGPIPE`，默认动作是**终止进程**。服务器必须忽略它（`signal(SIGPIPE, SIG_IGN)`）或使用 `MSG_NOSIGNAL`，然后检查 `write` 的返回值。' }
      ]
    },
    {
      id: 'concurrent', title: '并发服务器：三种扩展方式',
      blocks: [
        { t: 'p', html: '上面的服务器一次只能服务一个客户端：第二个客户端必须等第一个断开。这显然不可接受。扩展方式有三种，正好对应第 10 章的三种并发模型。' },
        { t: 'table', head: ['模型', '做法', '优点', '缺点'], rows: [
          ['进程', '每个连接 fork 一个子进程', '隔离性好，编程简单', '进程开销大，共享状态难'],
          ['线程', '每个连接 pthread_create', '开销小，易共享数据', '需要处理竞态与同步'],
          ['事件驱动', '单进程 + select/epoll 多路复用', '开销最小，可支撑数万连接', '编程复杂，阻塞调用会卡住全部']
        ] },
        { t: 'code', lang: 'c', title: '进程版并发服务器', code: String.raw`while (1) {
    connfd = Accept(listenfd, ...);
    if (Fork() == 0) {              // 子进程
        Close(listenfd);            // 子进程不需要监听套接字
        echo(connfd);               // 服务这个客户端
        Close(connfd);
        exit(0);                    // 子进程退出
    }
    Close(connfd);                  // 父进程关掉自己的副本
    // 还要用 SIGCHLD 处理函数回收僵尸子进程
}` },
        { t: 'p', html: '注意两个 `close(connfd)`：父子进程各持有一份描述符副本，引用计数为 2。只有两边都关闭，连接才会真正释放。父进程不关会一直占着这个 fd，很快耗尽。' },
        { t: 'p', html: '**事件驱动**服务器用一个循环 + `select`/`epoll` 同时监视所有连接：谁有数据就处理谁，从不阻塞。它没有线程切换开销，是 nginx、Redis 这类高并发服务的基石。代价是不能有任何阻塞调用（磁盘 I/O 要用异步接口），且逻辑被拆成状态机。' }
      ]
    },
    {
      id: 'http', title: 'HTTP：跑在套接字上的文本协议',
      blocks: [
        { t: 'p', html: 'Web 服务器就是一个说 HTTP 的 echo 服务器。浏览器连上来，发一段文本，服务器解析后回一段文本。' },
        { t: 'code', lang: 'http', title: '请求与响应', code: String.raw`GET /index.html HTTP/1.1        ← 请求行：方法 路径 版本
Host: example.com               ← 头部字段
User-Agent: curl/8.0
Accept: */*
                                ← 空行：头部结束
（GET 通常没有 body）

HTTP/1.1 200 OK                 ← 状态行
Content-Type: text/html; charset=utf-8
Content-Length: 1328            ← 有了它，客户端才知道 body 有多长
Connection: keep-alive
                                ← 空行
<!DOCTYPE html>...              ← body` },
        { t: 'p', html: '服务器的处理流程：`accept` → 读请求行 → 读头部直到空行 → 解析方法与 URI → 判断是静态文件还是动态内容 → 写响应（状态行 + 头部 + body）→ 关闭或保持连接。' },
        { t: 'p', html: '**静态内容**直接从磁盘读文件返回；**动态内容**要执行程序（CGI、FastCGI、反向代理到应用服务器）。无论哪种，关键都是**正确设置 Content-Length**——否则客户端只能靠连接关闭判断结束，无法复用连接。' },
        { t: 'p', html: 'HTTP/1.1 默认**持久连接**：一个 TCP 连接上可以发多个请求。这大幅减少了握手开销，但也要求服务器准确解析每个请求的边界（Content-Length 或 chunked 编码），否则请求会错位。' },
        { t: 'note', kind: 'link', title: '把这一章串起来', html: '浏览器地址栏回车 → DNS 解析（UDP）→ TCP 三次握手（第 9 章）→ 套接字 read/write（第 8 章）→ 服务器 fork/线程处理（第 6、10 章）→ 读文件（第 7 章的 mmap 或第 8 章的 read）→ 页面渲染。**一次点击，全书的知识都在跑。**' }
      ]
    }
  ],
  terms: [
    { term: '套接字', en: 'socket', def: '通信端点，在 Unix 中表现为文件描述符，支持双向字节流。' },
    { term: '端口', en: 'port', def: '16 位整数，用于在同一 IP 上区分不同服务，需转网络字节序。' },
    { term: '监听套接字', en: 'listening socket', def: 'bind + listen 之后用于接受连接的套接字，不传输数据。' },
    { term: '连接套接字', en: 'connected socket', def: 'accept 返回的新描述符，代表一条具体连接。' },
    { term: 'backlog', en: 'backlog', def: 'listen 的参数，指定已完成握手但未被 accept 取走的连接队列长度。' },
    { term: 'EOF', en: 'end of file', def: '对端关闭连接时 read 返回 0，是判断连接结束的唯一可靠信号。' },
    { term: 'getaddrinfo', en: 'getaddrinfo', def: '协议无关的地址解析函数，支持 IPv4/IPv6 与 DNS。' },
    { term: '字节流', en: 'byte stream', def: 'TCP 不保留消息边界，应用层需自己定界（行、长度、分隔符）。' },
    { term: 'SIGPIPE', en: 'SIGPIPE', def: '向已关闭的套接字写数据时产生的信号，默认终止进程。' },
    { term: '事件驱动', en: 'event-driven', def: '用 select/epoll 单线程处理多连接，无阻塞、无切换开销。' },
    { term: 'HTTP', en: 'HyperText Transfer Protocol', def: '请求-响应式文本协议，由请求行/状态行、头部、空行与 body 组成。' },
    { term: '持久连接', en: 'persistent connection', def: '同一 TCP 连接上复用多个请求，减少握手开销。' }
  ],
  takeaway: [
    '套接字就是 fd：第 8 章的一切接口都能用，只是对端在网络另一头。',
    '监听套接字只负责接客，accept 返回的新 fd 才是连接。',
    'TCP 是字节流，没有消息边界，协议必须自己定界。',
    '并发服务器三种模型：进程、线程、事件驱动，各有取舍。',
    'HTTP 只是文本协议，理解它不需要魔法，只需要读懂头部。'
  ],
  quiz: [
    {
      q: '服务器端 `accept` 返回的是什么？',
      opts: ['监听套接字本身', '一个代表新连接的文件描述符', '客户端的 IP 地址', '一个线程 id'],
      a: 1,
      exp: 'accept 返回一个新的已连接描述符（connfd），监听套接字继续用于接受后续连接。混淆二者是初学者最常见的错误。'
    },
    {
      q: '什么时候 `read` 在套接字上返回 0？',
      opts: ['没有数据可读时', '对端关闭了连接（EOF）', '发生错误时', '缓冲区满时'],
      a: 1,
      exp: '返回 0 表示 EOF，即对端已关闭写端。返回 −1 才是错误（EAGAIN 表示非阻塞模式下暂时无数据）。'
    },
    {
      q: '为什么服务端读到 EOF 后必须 `close(connfd)`？',
      opts: ['因为不关会触发 SIGPIPE', '因为描述符是有限资源，不关会泄漏，最终无法接受新连接', '因为 TCP 要求如此', '因为不关会导致数据丢失'],
      a: 1,
      exp: '每个进程的 fd 数量有上限（通常 1024 或更高），长跑服务器不关 connfd 会迅速耗尽描述符，accept 开始失败。'
    },
    {
      q: '端口 8080 在 `sockaddr_in` 中应该怎么填？',
      opts: ['直接赋 8080', 'htons(8080)', 'htonl(8080)', 'inet_pton("8080")'],
      a: 1,
      exp: '端口是 16 位，需要用 htons 转成网络字节序（大端）。IP 地址用 inet_pton 或 htonl。'
    },
    {
      q: '事件驱动服务器相对线程模型的优势是？',
      opts: ['编程更简单', '没有线程切换开销，单线程即可支撑大量连接', '不需要处理并发问题', '支持更大的缓冲区'],
      a: 1,
      exp: 'select/epoll 让单线程同时等待多个 fd，省去了上下文切换与线程栈开销，因此能支撑数万连接；代价是逻辑被拆成状态机。'
    },
    {
      q: 'HTTP 响应中 `Content-Length` 的作用是？',
      opts: ['告诉客户端服务器处理耗时', '告诉客户端 body 有多少字节，以便确定消息边界', '指定缓存时间', '声明字符编码'],
      a: 1,
      exp: 'TCP 是字节流，客户端必须知道 body 长度才能判断响应何时结束。缺少它就只能靠关闭连接来定界，无法复用连接。'
    }
  ]
});
