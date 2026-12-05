export interface CheatSheetItem {
  id: string
  category: 'Big-O' | 'Algorithms' | 'SQL' | 'HTTP' | 'Git' | 'Linux'
  titleEn: string
  titleAr: string
  snippet: string
  noteEn: string
  noteAr: string
}

export const CS_CHEAT_SHEET: CheatSheetItem[] = [
  {
    id: 'bigo-ds',
    category: 'Big-O',
    titleEn: 'Core Data Structures Complexity',
    titleAr: 'تعقيد هياكل البيانات الأساسية (Big-O)',
    snippet: 'Array: Access O(1), Search O(n), Insert/Del O(n)\nHashMap: Avg O(1) lookup/insert, Worst O(n)\nBalanced BST (AVL/RB): O(log n) all ops\nHeap / PriorityQueue: Peek O(1), Push/Pop O(log n)',
    noteEn: 'Pick HashMap for O(1) lookup, Heap for top-K / Dijkstra, BST for ordered ranges.',
    noteAr: 'استخدم HashMap للبحث السريع O(1)، وHeap لأكبر/أصغر عناصر، وBST للبيانات المرتبة.',
  },
  {
    id: 'bigo-sort',
    category: 'Big-O',
    titleEn: 'Sorting Algorithms Comparison',
    titleAr: 'مقارنة خوارزميات الترتيب',
    snippet: 'MergeSort:  O(n log n) always | Space O(n) | Stable\nQuickSort:  O(n log n) avg, O(n²) worst | In-place\nHeapSort:   O(n log n) always | Space O(1)\nCounting/Radix: O(n + k) non-comparison',
    noteEn: 'TimSort (Python/JS V8) combines MergeSort + InsertionSort for O(n log n) stable sorting.',
    noteAr: 'MergeSort مضمون O(n log n) وثابت (Stable)، وQuickSort سريع جداً عملياً في الذاكرة.',
  },
  {
    id: 'algo-graph',
    category: 'Algorithms',
    titleEn: 'Graph Traversal & Shortest Path',
    titleAr: 'خوارزميات الجراف وأقصر مسار',
    snippet: 'BFS (Queue):      O(V+E) — Shortest path (unweighted)\nDFS (Stack/Rec):  O(V+E) — Cycles, Topo Sort, SCC\nDijkstra (Heap):  O((V+E) log V) — Non-negative weights\nBellman-Ford:     O(V*E) — Handles negative weights',
    noteEn: 'Always check if edge weights can be negative before picking Dijkstra.',
    noteAr: 'BFS لأقصر مسار بدون أوزان، وDijkstra للأوزان الموجبة، وBellman-Ford لو فيه أوزان سالبة.',
  },
  {
    id: 'algo-dp',
    category: 'Algorithms',
    titleEn: 'Dynamic Programming Pattern',
    titleAr: 'خطوات حل مسائل Dynamic Programming',
    snippet: '1. Define state: dp[i] or dp[i][j]\n2. Recurrence: transition from smaller subproblems\n3. Base cases: dp[0] = ...\n4. Memoization (Top-Down) vs Tabulation (Bottom-Up)',
    noteEn: 'Look for optimal substructure + overlapping subproblems (Knapsack, LCS, LIS, Coin Change).',
    noteAr: 'لو المسألة بتتكرر فيها نفس الحسابات الفرعية: حدد الـ State ثم الـ Transition ثم Base Case.',
  },
  {
    id: 'sql-joins',
    category: 'SQL',
    titleEn: 'SQL Joins & Indexing Essentials',
    titleAr: 'أنواع SQL Joins والفهارس',
    snippet: 'INNER JOIN: matching rows in both tables\nLEFT JOIN:  all left rows + matching right (NULL if none)\nCREATE INDEX idx_name ON table(col1, col2);\nEXPLAIN ANALYZE SELECT ...;',
    noteEn: 'Composite B-Tree index (a, b) serves queries on (a) and (a, b), not (b) alone.',
    noteAr: 'الفهرس المركب (a, b) يسرّع الاستعلام على a أو (a, b) معاً، واستخدم EXPLAIN ANALYZE للقياس.',
  },
  {
    id: 'sql-window',
    category: 'SQL',
    titleEn: 'SQL Window Functions',
    titleAr: 'دوال النوافذ في SQL (Window Functions)',
    snippet: 'SELECT user_id, amount,\n  ROW_NUMBER() OVER (PARTITION BY user_id ORDER BY created_at DESC) AS rn,\n  SUM(amount) OVER (PARTITION BY user_id) AS total\nFROM orders;',
    noteEn: 'Window functions compute aggregates without collapsing rows like GROUP BY.',
    noteAr: 'تحسب التجميع أو الترتيب داخل مجموعات بدون ما تدمج الصفوف زي GROUP BY.',
  },
  {
    id: 'http-codes',
    category: 'HTTP',
    titleEn: 'HTTP Status Codes & REST Semantics',
    titleAr: 'أكواد حالة HTTP في الـ APIs',
    snippet: '200 OK · 201 Created · 204 No Content\n301 Moved Permanently · 304 Not Modified\n400 Bad Request · 401 Unauthorized · 403 Forbidden\n404 Not Found · 409 Conflict · 429 Too Many Requests\n500 Internal Error · 502 Bad Gateway · 503 Unavailable',
    noteEn: '401 = unauthenticated (who are you?); 403 = authenticated but forbidden (no permission).',
    noteAr: '401 معناها غير مسجل دخول، أما 403 معناها مسجل دخول لكن معندوش صلاحية.',
  },
  {
    id: 'git-daily',
    category: 'Git',
    titleEn: 'Git Production Workflow',
    titleAr: 'أوامر Git الأساسية للشغل',
    snippet: 'git checkout -b feat/my-feature\ngit status -sb && git diff --stat\ngit stash push -m "wip" && git stash pop\ngit rebase -i HEAD~3\ngit log --oneline --graph --decorate -n 15',
    noteEn: 'Use feature branches and avoid force-pushing shared main branches.',
    noteAr: 'اشتغل دايماً على فرع ميزة منفصل وتجنب force-push على الفرع الرئيسي.',
  },
  {
    id: 'linux-cli',
    category: 'Linux',
    titleEn: 'Linux / DevOps Diagnostics',
    titleAr: 'أوامر Linux و DevOps السريعة',
    snippet: 'ss -tulpn                 # listening ports\ndf -h && du -sh *         # disk usage\nps aux | grep node        # running processes\ntail -f /var/log/app.log  # live log stream\ncurl -i -X POST -H "Content-Type: application/json" URL',
    noteEn: 'Handy commands for debugging servers, ports, memory, and HTTP APIs.',
    noteAr: 'أوامر أساسية لفحص البورتات، مساحة القرص، العمليات الشغالة واختبار الـ APIs.',
  },
]
