/**
 * Bilingual CS, Software Engineering & Productivity Knowledge Base.
 *
 * Powers instant, structured offline answers in Arabic & English and serves as
 * a deterministic reference tool (`lookup_cs_knowledge`) for both the local
 * agent and remote LLMs.
 */

export interface KnowledgeArticle {
  id: string
  keywords: string[]
  titleEn: string
  titleAr: string
  bodyEn: string
  bodyAr: string
}

export const CS_KNOWLEDGE_BASE: KnowledgeArticle[] = [
  {
    id: 'bfs-dfs',
    keywords: ['bfs', 'dfs', 'breadth', 'depth', 'traversal', 'graph', 'جراف', 'بحث بالعرض', 'بحث بالعمق'],
    titleEn: 'BFS vs DFS (Graph & Tree Traversal)',
    titleAr: 'الفرق بين BFS و DFS في الجراف والأشجار',
    bodyEn: [
      '• BFS (Breadth-First Search): Uses a Queue (FIFO), explores level by level. Time O(V+E), Space O(V). Best for shortest path in unweighted graphs and level-order traversal.',
      '• DFS (Depth-First Search): Uses a Stack or Recursion, goes deep before backtracking. Time O(V+E), Space O(h). Best for cycle detection, topological sort, connected components, and backtracking.',
      '• Rule of thumb: Need minimum hops? Pick BFS. Need all paths, topological ordering, or memory-light deep search? Pick DFS.',
    ].join('\n'),
    bodyAr: [
      '• BFS (البحث بالعرض): بيستخدم Queue (طابور) ويمشي مستوى بمستوى. التعقيد O(V+E). الأفضل لإيجاد أقصر مسار في جراف بدون أوزان.',
      '• DFS (البحث بالعمق): بيستخدم Stack أو Recursion ويدخل لأعمق نقطة قبل ما يرجع. التعقيد O(V+E). الأفضل لاكتشاف الدورات (Cycles)، الترتيب الطوبولوجي (Topological Sort)، ومسائل الـ Backtracking.',
      '• الخلاصة: محتاج أقل عدد خطوات؟ استخدم BFS. محتاج استكشاف كل المسارات أو الترتيب الطوبولوجي؟ استخدم DFS.',
    ].join('\n'),
  },
  {
    id: 'bigo',
    keywords: ['big o', 'big-o', 'bigo', 'complexity', 'تعقيد', 'الوقت', 'time complexity', 'space complexity', 'asymptotic'],
    titleEn: 'Big-O Complexity Guide',
    titleAr: 'دليل تعقيد الخوارزميات (Big-O)',
    bodyEn: [
      'Growth order (fastest → slowest): O(1) < O(log n) < O(n) < O(n log n) < O(n²) < O(2ⁿ) < O(n!).',
      '• O(1): Array index, HashMap lookup (avg).',
      '• O(log n): Binary Search, Balanced BST ops.',
      '• O(n): Linear scan, Two Pointers, Sliding Window.',
      '• O(n log n): MergeSort, HeapSort, QuickSort (avg).',
      '• O(n²): Nested loops, Bubble/Insertion sort — watch out when n > 10⁴.',
    ].join('\n'),
    bodyAr: [
      'الترتيب من الأسرع للأبطأ: O(1) < O(log n) < O(n) < O(n log n) < O(n²) < O(2ⁿ) < O(n!).',
      '• O(1): الوصول بعنصر في Array أو HashMap.',
      '• O(log n): Binary Search أو شجرة متوازنة (AVL/RB).',
      '• O(n): حلقة واحدة، Two Pointers، Sliding Window.',
      '• O(n log n): MergeSort و HeapSort و QuickSort (متوسط).',
      '• O(n²): حلقتين متداخلتين — بتبقى بطيئة لو n أكبر من 10,000.',
    ].join('\n'),
  },
  {
    id: 'dp',
    keywords: ['dynamic programming', 'dp', 'memoization', 'tabulation', 'knapsack', 'برمجة ديناميكية', 'ديناميك'],
    titleEn: 'Dynamic Programming (DP) Playbook',
    titleAr: 'طريقة حل مسائل Dynamic Programming (DP)',
    bodyEn: [
      'DP applies when a problem has (1) Optimal Substructure and (2) Overlapping Subproblems.',
      '1. Define state: what uniquely identifies a subproblem? e.g. dp[i][w].',
      '2. Write transition (recurrence): how does dp[i] depend on earlier states?',
      '3. Set base cases (e.g. dp[0] = 0).',
      '4. Implement Top-Down (Recursion + Memo cache) or Bottom-Up (Iterative table, often space-optimizable).',
    ].join('\n'),
    bodyAr: [
      'تستخدم DP لما يكون فيه شرطين: (1) الحل الأمثل بيتبني من حلول فرعية مثلى، (2) نفس المسائل الفرعية بتتكرر.',
      '1. حدد الـ State: إيه المتغيرات اللي توصف الحالة؟ مثلاً dp[i].',
      '2. اكتب معادلة الانتقال (Transition) من الحالات الأصغر.',
      '3. حدد الـ Base Cases (نقطة البداية).',
      '4. اختار Top-Down (Recursion + Memoization) أو Bottom-Up (جدول بـ Loops لتوفير الـ Stack).',
    ].join('\n'),
  },
  {
    id: 'dijkstra',
    keywords: ['dijkstra', 'bellman', 'shortest path', 'أقصر مسار', 'ديكسترا', 'دايكسترا'],
    titleEn: 'Dijkstra vs Bellman-Ford',
    titleAr: 'خوارزمية Dijkstra و Bellman-Ford لأقصر مسار',
    bodyEn: [
      '• Dijkstra: Greedy + Min-Heap Priority Queue. Complexity O((V + E) log V). Requires NON-NEGATIVE edge weights.',
      '• Bellman-Ford: Relaxes all edges V-1 times. Complexity O(V * E). Works with negative weights and detects negative cycles.',
      '• Floyd-Warshall: All-pairs shortest path in O(V³) for small dense graphs (V ≤ 400).',
    ].join('\n'),
    bodyAr: [
      '• Dijkstra: بتستخدم Min-Heap وتعقيدها O((V + E) log V)، بس شرطها إن كل الأوزان تكون غير سالبة (>= 0).',
      '• Bellman-Ford: تعقيدها O(V * E)، بتشتغل مع الأوزان السالبة وتكتشف الدورات السالبة (Negative Cycles).',
      '• Floyd-Warshall: تجيب أقصر مسار بين كل زوجين من النقاط بتعقيد O(V³).',
    ].join('\n'),
  },
  {
    id: 'sorting',
    keywords: ['sort', 'quicksort', 'mergesort', 'heapsort', 'timsort', 'ترتيب', 'فرز'],
    titleEn: 'Sorting Algorithms Cheat Guide',
    titleAr: 'مقارنة سريعة لخوارزميات الترتيب',
    bodyEn: [
      '• MergeSort: Guaranteed O(n log n), Stable, uses O(n) extra memory. Great for linked lists & external sorting.',
      '• QuickSort: O(n log n) average, O(n²) worst-case (avoid with randomized/median-of-3 pivot), In-place O(log n) stack, cache-friendly.',
      '• HeapSort: Guaranteed O(n log n), O(1) space, not stable.',
      '• Counting / Radix Sort: Linear O(n + k) when keys are bounded integers.',
    ].join('\n'),
    bodyAr: [
      '• MergeSort: دايماً O(n log n) وثابت (Stable) لكنه يحتاج ذاكرة O(n).',
      '• QuickSort: متوسط O(n log n) وسريع جداً عملياً في الـ Cache، لكن أسوأ حالة O(n²) لو اختيار الـ Pivot سيئ.',
      '• HeapSort: دايماً O(n log n) وذاكرة O(1) بدون مساحة إضافية.',
      '• Counting/Radix Sort: أسرع من O(n log n) للأرقام الصحيحة المحدودة بتعقيد O(n + k).',
    ].join('\n'),
  },
  {
    id: 'os-process-thread',
    keywords: ['process', 'thread', 'deadlock', 'mutex', 'semaphore', 'os', 'operating system', 'نظم تشغيل', 'ديدلوك', 'خيوط'],
    titleEn: 'OS: Process vs Thread & Deadlock',
    titleAr: 'نظم التشغيل: Process vs Thread والـ Deadlock',
    bodyEn: [
      '• Process: Independent program in execution with isolated virtual memory space. Heavy context switch.',
      '• Thread: Lightweight execution unit inside a process; shares heap & code, owns its own stack & registers.',
      '• Deadlock (4 Coffman conditions): (1) Mutual Exclusion, (2) Hold & Wait, (3) No Preemption, (4) Circular Wait. Break any one condition (e.g., strict lock ordering) to prevent deadlock.',
    ].join('\n'),
    bodyAr: [
      '• Process: برنامج مستقل له مساحة ذاكرة معزولة، والتبديل بينه وبين غيره أثقل.',
      '• Thread: وحدة تنفيذ خفيفة جوا الـ Process بتشارك الـ Heap والكود لكن ليها Stack و Registers خاصة بيها.',
      '• Deadlock يحصل عند تحقق 4 شروط معاً: Mutual Exclusion + Hold & Wait + No Preemption + Circular Wait. لو كسرت شرط واحد (زي توحيد ترتيب حجز الـ Locks) تمنع الـ Deadlock.',
    ].join('\n'),
  },
  {
    id: 'dbms-acid-norm',
    keywords: ['acid', 'sql', 'database', 'dbms', 'normalization', '1nf', '2nf', '3nf', 'index', 'join', 'قواعد بيانات', 'نورماليزيشن', 'تطبيع'],
    titleEn: 'Databases: ACID, Normalization & Indexing',
    titleAr: 'قواعد البيانات: ACID والتطبيع (Normalization) والفهارس',
    bodyEn: [
      '• ACID: Atomicity (all or nothing), Consistency (valid state/constraints), Isolation (concurrent txns don’t corrupt), Durability (committed data survives crashes).',
      '• Normalization: 1NF (atomic values, no repeating groups) → 2NF (no partial dependency on composite PK) → 3NF (no transitive dependency between non-key columns).',
      '• Indexing: B-Tree index turns O(n) table scans into O(log n) lookups, at the cost of extra write/storage overhead.',
    ].join('\n'),
    bodyAr: [
      '• ACID: Atomicity (العملية كلها تنجح أو كلها تتلغي)، Consistency (الحفاظ على قواعد البيانات)، Isolation (عزل العمليات المتزامنة)، Durability (حفظ البيانات حتى لو السيرفر فصل).',
      '• التطبيع (Normalization): 1NF قيم ذرية بدون تكرار → 2NF إزالة الاعتماد الجزئي على المفتاح المركب → 3NF إزالة الاعتماد المتعدي بين الأعمدة غير المفتاحية.',
      '• الفهارس (B-Tree Index): تحول البحث من O(n) إلى O(log n) لكن بتزود شوية وقت في الـ INSERT/UPDATE.',
    ].join('\n'),
  },
  {
    id: 'tcp-udp-http',
    keywords: ['tcp', 'udp', 'http', 'https', 'osi', 'network', 'rest', 'dns', 'شبكات', 'بروتوكول'],
    titleEn: 'Networking: TCP vs UDP & HTTP/REST',
    titleAr: 'الشبكات: الفرق بين TCP و UDP و HTTP',
    bodyEn: [
      '• TCP: Connection-oriented (3-way handshake SYN/SYN-ACK/ACK), reliable ordered delivery, congestion control. Used for HTTP, DBs, Email.',
      '• UDP: Connectionless, minimal header, no retransmission — low latency. Used for video calls, gaming, DNS, QUIC/HTTP3.',
      '• REST/HTTP: GET (read), POST (create), PUT/PATCH (update), DELETE (remove). 401 = not logged in, 403 = forbidden, 429 = rate-limited.',
    ].join('\n'),
    bodyAr: [
      '• TCP: بيبدأ بـ 3-Way Handshake، يضمن وصول البيانات مرتبة وبدون فقدان. يُستخدم في HTTP وقواعد البيانات والملفات.',
      '• UDP: بدون اتصال مسبق وأسرع بكتير (Latency قليل) بدون إعادة إرسال. مثالي للألعاب، مكالمات الفيديو، DNS و HTTP/3.',
      '• HTTP Status: 200 نجاح، 201 تم الإنشاء، 401 محتاج تسجيل دخول، 403 ممنوع الصلاحية، 404 غير موجود، 500 خطأ سيرفر.',
    ].join('\n'),
  },
  {
    id: 'solid-oop',
    keywords: ['solid', 'oop', 'object oriented', 'design pattern', 'singleton', 'factory', 'polymorphism', 'encapsulation', 'برمجة كائنية', 'سوليد'],
    titleEn: 'OOP & SOLID Design Principles',
    titleAr: 'مبادئ SOLID والبرمجة الكائنية (OOP)',
    bodyEn: [
      '• S — Single Responsibility: One module/class = one clear reason to change.',
      '• O — Open/Closed: Open for extension, closed for modification.',
      '• L — Liskov Substitution: Subtypes must work safely wherever their base type is expected.',
      '• I — Interface Segregation: Prefer small focused interfaces over bloated ones.',
      '• D — Dependency Inversion: Depend on abstractions, not concrete implementations.',
    ].join('\n'),
    bodyAr: [
      '• S (المسؤولية الواحدة): كل كلاس أو موديول ليه وظيفة واحدة واضحة.',
      '• O (مفتوح للتوسع مغلق للتعديل): تضيف ميزات جديدة بدون تكسير الكود القديم.',
      '• L (إحلال ليسكوف): أي كلاس فرعي لازم يشتغل مكان الكلاس الأب بدون مشاكل.',
      '• I (فصل الواجهات): واجهات صغيرة مركزة بدل واجهة ضخمة واحدة.',
      '• D (عكس الاعتمادية): اعتمد على Interfaces/Abstractions بدل التنفيذ المباشر.',
    ].join('\n'),
  },
  {
    id: 'system-design',
    keywords: ['system design', 'cache', 'redis', 'load balancer', 'sharding', 'cap theorem', 'microservices', 'scaling', 'تصميم أنظمة', 'كاش'],
    titleEn: 'System Design Building Blocks',
    titleAr: 'أساسيات تصميم الأنظمة (System Design)',
    bodyEn: [
      '• Load Balancer: Distributes traffic across stateless servers (Round-Robin / Least Connections).',
      '• Caching (Redis / CDN): Cache-aside pattern speeds up hot reads; always define TTL + invalidation strategy.',
      '• Database Scaling: Read Replicas for read-heavy workloads; Sharding/Partitioning for massive writes.',
      '• CAP Theorem: Under a Network Partition (P), distributed systems trade off Consistency (C) vs Availability (A).',
    ].join('\n'),
    bodyAr: [
      '• Load Balancer: يوزع الضغط على السيرفرات بالتساوي ويمنع نقطة الفشل الواحدة.',
      '• Caching (Redis / CDN): يسرّع القراءة المتكررة جداً، بس مهم تحدد TTL وسياسة تحديث الكاش.',
      '• توسيع قواعد البيانات: Read Replicas للقراءة الكثيرة، وSharding لتقسيم البيانات الضخمة.',
      '• قاعدة CAP: عند حدوث انقطاع شبكة (P) لازم تختار بين التناسق الصارم (C) أو التوفر المستمر (A).',
    ].join('\n'),
  },
  {
    id: 'study-science',
    keywords: ['study', 'pomodoro', 'active recall', 'spaced repetition', 'feynman', 'focus', 'مذاكرة', 'تركيز', 'بومودورو', 'ازاي اذاكر'],
    titleEn: 'High-Retention Engineering Study Protocol',
    titleAr: 'أقوى نظام مذاكرة وتحصيل للبرمجة والحاسبات',
    bodyEn: [
      '1. Active Recall > Passive Reading: Close notes and write code/explanations from memory (use Flashcards in Tools Hub).',
      '2. Spaced Repetition (SM-2): Review on Day 1, Day 3, Day 7, Day 14 to lock knowledge into long-term memory.',
      '3. Focused Sprints: 45–50m deep work + 10m break (or 25/5 Pomodoro) with zero phone distractions.',
      '4. Feynman Check: Explain the algorithm in 3 plain sentences + code it without autocomplete.',
    ].join('\n'),
    bodyAr: [
      '1. الاسترجاع النشط (Active Recall): اقفل المذكرة وحاول تكتب الكود أو الفكرة من دماغك — أقوى 3 أضعاف من القراءة السلبية (استخدم بطاقات المراجعة في مركز الأدوات).',
      '2. التكرار المتباعد (SM-2): راجع المعلومة بعد يوم ثم 3 أيام ثم أسبوع عشان تثبت في الذاكرة طويلة المدى.',
      '3. جلسات تركيز عميق: 50 دقيقة تركيز + 10 دقائق راحة (أو 25/5 بومودورو) مع إبعاد الموبايل.',
      '4. قاعدة فاينمان: لو قدرت تشرح الخوارزمية ببساطة في 3 سطور وتكتب كودها من الصفر، يبقى فهمتها صح.',
    ].join('\n'),
  },
]

export function lookupCsKnowledge(query: string, lang: 'en' | 'ar'): KnowledgeArticle | null {
  const q = query.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  let best: { article: KnowledgeArticle; score: number } | null = null

  for (const article of CS_KNOWLEDGE_BASE) {
    let score = 0
    for (const kw of article.keywords) {
      const nkw = kw.toLowerCase().replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
      if (q.includes(nkw)) {
        score += nkw.length >= 4 ? 3 : 2
      }
    }
    if (score > 0 && (!best || score > best.score)) {
      best = { article, score }
    }
  }

  // Require clear intent match so ordinary commands don't collide
  if (!best) return null
  void lang
  return best.article
}
