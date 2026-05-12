const API_BASE = '';

class LibraryApp {
    constructor() {
        this.initEventListeners();
        this.loadBooks();
        this.loadCategories();
        this.loadStatistics();
        this.loadTopBooks();
        this.loadActiveBorrows();
    }

    initEventListeners() {
        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => this.switchTab(e.target.dataset.tab));
        });

        document.getElementById('addBookBtn').addEventListener('click', () => this.openBookModal());
        document.getElementById('bookForm').addEventListener('submit', (e) => this.handleBookSubmit(e));
        document.getElementById('cancelBookBtn').addEventListener('click', () => this.closeBookModal());
        document.querySelectorAll('#bookModal .close').forEach(btn => {
            btn.addEventListener('click', () => this.closeBookModal());
        });

        document.getElementById('borrowForm').addEventListener('submit', (e) => this.handleBorrowSubmit(e));
        document.getElementById('cancelBorrowBtn').addEventListener('click', () => this.closeBorrowModal());
        document.querySelectorAll('#borrowModal .close').forEach(btn => {
            btn.addEventListener('click', () => this.closeBorrowModal());
        });

        document.getElementById('bookSearch').addEventListener('input', () => this.loadBooks());
        document.getElementById('categoryFilter').addEventListener('change', () => this.loadBooks());
        document.getElementById('borrowSearch').addEventListener('input', () => this.loadBorrowableBooks());
        document.getElementById('historyBorrowerSearch').addEventListener('input', () => this.loadBorrowHistory());
        document.getElementById('historyBookSearch').addEventListener('input', () => this.loadBorrowHistory());

        document.getElementById('csvImport').addEventListener('change', (e) => this.handleCSVImport(e));
    }

    switchTab(tabName) {
        document.querySelectorAll('.tab-btn').forEach(btn => btn.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));

        document.querySelector(`.tab-btn[data-tab="${tabName}"]`).classList.add('active');
        document.getElementById(tabName).classList.add('active');

        if (tabName === 'borrow') {
            this.loadBorrowableBooks();
            this.loadActiveBorrows();
        } else if (tabName === 'history') {
            this.loadBorrowHistory();
        } else if (tabName === 'statistics') {
            this.loadStatistics();
            this.loadTopBooks();
        }
    }

    async loadBooks() {
        const search = document.getElementById('bookSearch').value;
        const category = document.getElementById('categoryFilter').value;

        let url = `${API_BASE}/api/books`;
        const params = new URLSearchParams();
        if (search) params.append('search', search);
        if (category) params.append('category', category);
        if (params.toString()) url += `?${params.toString()}`;

        try {
            const response = await fetch(url);
            const books = await response.json();
            this.renderBooks(books);
        } catch (error) {
            this.showToast('加载书籍失败', 'error');
        }
    }

    renderBooks(books) {
        const grid = document.getElementById('booksGrid');
        
        if (books.length === 0) {
            grid.innerHTML = `
                <div class="empty-state">
                    <div class="icon">📚</div>
                    <p>暂无书籍，点击上方按钮添加书籍或批量导入</p>
                </div>
            `;
            return;
        }

        grid.innerHTML = books.map(book => `
            <div class="book-card">
                <div class="book-cover">
                    ${book.cover_url ? `<img src="${book.cover_url}" alt="${book.title}">` : '<span class="placeholder">📖</span>'}
                </div>
                <div class="book-info">
                    <h3>${this.escapeHtml(book.title)}</h3>
                    <p class="author">${this.escapeHtml(book.author)}</p>
                    <div class="meta">
                        <span class="category">${this.escapeHtml(book.category)}</span>
                        <span class="${book.stock > 0 ? 'in-stock' : 'out-stock'}">库存: ${book.stock}</span>
                        <span>ISBN: ${this.escapeHtml(book.isbn)}</span>
                    </div>
                    <div class="book-actions">
                        <button class="btn btn-primary btn-sm" onclick="app.openBorrowModal(${book.id})">借阅</button>
                        <button class="btn btn-secondary btn-sm" onclick="app.openBookModal(${book.id})">编辑</button>
                        <button class="btn btn-danger btn-sm" onclick="app.deleteBook(${book.id})">删除</button>
                    </div>
                </div>
            </div>
        `).join('');
    }

    async loadCategories() {
        try {
            const response = await fetch(`${API_BASE}/api/books`);
            const books = await response.json();
            const categories = [...new Set(books.map(book => book.category))];
            
            const select = document.getElementById('categoryFilter');
            select.innerHTML = '<option value="">全部分类</option>' + 
                categories.map(cat => `<option value="${this.escapeHtml(cat)}">${this.escapeHtml(cat)}</option>`).join('');
        } catch (error) {
            console.error('加载分类失败', error);
        }
    }

    async loadBorrowableBooks() {
        const search = document.getElementById('borrowSearch').value;

        let url = `${API_BASE}/api/books`;
        if (search) url += `?search=${encodeURIComponent(search)}`;

        try {
            const response = await fetch(url);
            const books = await response.json();
            const availableBooks = books.filter(book => book.stock > 0);
            this.renderBorrowableBooks(availableBooks);
        } catch (error) {
            this.showToast('加载书籍失败', 'error');
        }
    }

    renderBorrowableBooks(books) {
        const list = document.getElementById('borrowList');
        
        if (books.length === 0) {
            list.innerHTML = `
                <div class="empty-state">
                    <div class="icon">📭</div>
                    <p>暂无可借阅的书籍</p>
                </div>
            `;
            return;
        }

        list.innerHTML = books.map(book => `
            <div class="book-card">
                <div class="book-cover">
                    ${book.cover_url ? `<img src="${book.cover_url}" alt="${book.title}">` : '<span class="placeholder">📖</span>'}
                </div>
                <div class="book-info">
                    <h3>${this.escapeHtml(book.title)}</h3>
                    <p class="author">${this.escapeHtml(book.author)}</p>
                    <div class="meta">
                        <span class="category">${this.escapeHtml(book.category)}</span>
                        <span class="in-stock">库存: ${book.stock}</span>
                    </div>
                    <div class="book-actions">
                        <button class="btn btn-primary" onclick="app.openBorrowModal(${book.id})">借阅</button>
                    </div>
                </div>
            </div>
        `).join('');
    }

    async loadActiveBorrows() {
        try {
            const response = await fetch(`${API_BASE}/api/borrow-records?active_only=true`);
            const records = await response.json();
            this.renderActiveBorrows(records);
        } catch (error) {
            this.showToast('加载借阅记录失败', 'error');
        }
    }

    renderActiveBorrows(records) {
        const container = document.getElementById('activeBorrowsTable');
        
        if (records.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="icon">📋</div>
                    <p>暂无未归还的借阅记录</p>
                </div>
            `;
            return;
        }

        container.innerHTML = `
            <table>
                <thead>
                    <tr>
                        <th>书名</th>
                        <th>借阅人</th>
                        <th>借阅日期</th>
                        <th>应还日期</th>
                        <th>状态</th>
                        <th>操作</th>
                    </tr>
                </thead>
                <tbody>
                    ${records.map(record => `
                        <tr>
                            <td>${this.escapeHtml(record.title)}</td>
                            <td>${this.escapeHtml(record.borrower)}</td>
                            <td>${this.formatDate(record.borrow_date)}</td>
                            <td>${this.formatDate(record.due_date)}</td>
                            <td>${record.overdue ? '<span class="overdue-badge">已逾期</span>' : '正常'}</td>
                            <td>
                                <button class="btn btn-primary btn-sm" onclick="app.returnBook(${record.id})">归还</button>
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    }

    async loadBorrowHistory() {
        const borrower = document.getElementById('historyBorrowerSearch').value;
        const bookTitle = document.getElementById('historyBookSearch').value;

        let url = `${API_BASE}/api/borrow-records`;
        const params = new URLSearchParams();
        if (borrower) params.append('borrower', borrower);
        if (bookTitle) params.append('book_title', bookTitle);
        if (params.toString()) url += `?${params.toString()}`;

        try {
            const response = await fetch(url);
            const records = await response.json();
            this.renderBorrowHistory(records);
        } catch (error) {
            this.showToast('加载历史记录失败', 'error');
        }
    }

    renderBorrowHistory(records) {
        const container = document.getElementById('historyTable');
        
        if (records.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="icon">📜</div>
                    <p>暂无借阅历史记录</p>
                </div>
            `;
            return;
        }

        container.innerHTML = `
            <table>
                <thead>
                    <tr>
                        <th>书名</th>
                        <th>作者</th>
                        <th>借阅人</th>
                        <th>借阅日期</th>
                        <th>应还日期</th>
                        <th>归还日期</th>
                        <th>状态</th>
                    </tr>
                </thead>
                <tbody>
                    ${records.map(record => `
                        <tr>
                            <td>${this.escapeHtml(record.title)}</td>
                            <td>${this.escapeHtml(record.author)}</td>
                            <td>${this.escapeHtml(record.borrower)}</td>
                            <td>${this.formatDate(record.borrow_date)}</td>
                            <td>${this.formatDate(record.due_date)}</td>
                            <td>${record.return_date ? this.formatDate(record.return_date) : '-'}</td>
                            <td>
                                ${record.return_date ? '已归还' : (record.overdue ? '<span class="overdue-badge">已逾期</span>' : '借阅中')}
                            </td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        `;
    }

    async loadStatistics() {
        try {
            const response = await fetch(`${API_BASE}/api/statistics`);
            const stats = await response.json();
            this.renderStatistics(stats);
        } catch (error) {
            this.showToast('加载统计数据失败', 'error');
        }
    }

    renderStatistics(stats) {
        const container = document.getElementById('statsCards');
        container.innerHTML = `
            <div class="stat-card">
                <div class="number">${stats.total_books}</div>
                <div class="label">馆藏书籍</div>
            </div>
            <div class="stat-card">
                <div class="number">${stats.total_stock}</div>
                <div class="label">总库存</div>
            </div>
            <div class="stat-card">
                <div class="number">${stats.borrowed}</div>
                <div class="label">借出数量</div>
            </div>
            <div class="stat-card">
                <div class="number">${stats.overdue}</div>
                <div class="label">逾期数量</div>
            </div>
        `;
    }

    async loadTopBooks() {
        try {
            const response = await fetch(`${API_BASE}/api/top-books`);
            const books = await response.json();
            this.renderTopBooks(books);
        } catch (error) {
            this.showToast('加载热门书籍失败', 'error');
        }
    }

    renderTopBooks(books) {
        const container = document.getElementById('topBooksList');
        
        const filteredBooks = books.filter(book => book.borrow_count > 0);
        
        if (filteredBooks.length === 0) {
            container.innerHTML = `
                <div class="empty-state">
                    <div class="icon">🏆</div>
                    <p>暂无借阅记录</p>
                </div>
            `;
            return;
        }

        container.innerHTML = filteredBooks.map((book, index) => `
            <div class="top-book-item">
                <div class="rank">${index + 1}</div>
                <div class="book-details">
                    <h4>${this.escapeHtml(book.title)}</h4>
                    <p>${this.escapeHtml(book.author)}</p>
                </div>
                <div class="borrow-count">被借阅 ${book.borrow_count} 次</div>
            </div>
        `).join('');
    }

    openBookModal(bookId = null) {
        const modal = document.getElementById('bookModal');
        const title = document.getElementById('bookModalTitle');
        const form = document.getElementById('bookForm');
        
        form.reset();
        document.getElementById('bookId').value = '';

        if (bookId) {
            title.textContent = '编辑书籍';
            this.loadBookData(bookId);
        } else {
            title.textContent = '添加书籍';
        }

        modal.classList.add('active');
    }

    async loadBookData(bookId) {
        try {
            const response = await fetch(`${API_BASE}/api/books/${bookId}`);
            const book = await response.json();
            
            document.getElementById('bookId').value = book.id;
            document.getElementById('bookTitle').value = book.title;
            document.getElementById('bookAuthor').value = book.author;
            document.getElementById('bookIsbn').value = book.isbn;
            document.getElementById('bookCategory').value = book.category;
            document.getElementById('bookStock').value = book.stock;
            document.getElementById('bookCoverUrl').value = book.cover_url || '';
        } catch (error) {
            this.showToast('加载书籍数据失败', 'error');
        }
    }

    closeBookModal() {
        document.getElementById('bookModal').classList.remove('active');
    }

    async handleBookSubmit(e) {
        e.preventDefault();
        
        const bookId = document.getElementById('bookId').value;
        const bookData = {
            title: document.getElementById('bookTitle').value,
            author: document.getElementById('bookAuthor').value,
            isbn: document.getElementById('bookIsbn').value,
            category: document.getElementById('bookCategory').value,
            stock: parseInt(document.getElementById('bookStock').value),
            cover_url: document.getElementById('bookCoverUrl').value
        };

        try {
            let response;
            if (bookId) {
                response = await fetch(`${API_BASE}/api/books/${bookId}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(bookData)
                });
            } else {
                response = await fetch(`${API_BASE}/api/books`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(bookData)
                });
            }

            if (response.ok) {
                this.showToast(bookId ? '书籍更新成功' : '书籍添加成功', 'success');
                this.closeBookModal();
                this.loadBooks();
                this.loadCategories();
                this.loadStatistics();
            } else {
                const error = await response.json();
                this.showToast(error.error || '操作失败', 'error');
            }
        } catch (error) {
            this.showToast('操作失败', 'error');
        }
    }

    async deleteBook(bookId) {
        if (!confirm('确定要删除这本书吗？')) return;

        try {
            const response = await fetch(`${API_BASE}/api/books/${bookId}`, {
                method: 'DELETE'
            });

            if (response.ok) {
                this.showToast('书籍删除成功', 'success');
                this.loadBooks();
                this.loadCategories();
                this.loadStatistics();
            } else {
                const error = await response.json();
                this.showToast(error.error || '删除失败', 'error');
            }
        } catch (error) {
            this.showToast('删除失败', 'error');
        }
    }

    async openBorrowModal(bookId) {
        try {
            const response = await fetch(`${API_BASE}/api/books/${bookId}`);
            const book = await response.json();
            
            document.getElementById('borrowBookId').value = book.id;
            document.getElementById('borrowBookInfo').innerHTML = `
                <div class="borrow-book-info">
                    <h4>${this.escapeHtml(book.title)}</h4>
                    <p>作者：${this.escapeHtml(book.author)}</p>
                    <p>可借库存：${book.stock} 本</p>
                </div>
            `;
            
            document.getElementById('borrowModal').classList.add('active');
        } catch (error) {
            this.showToast('加载书籍信息失败', 'error');
        }
    }

    closeBorrowModal() {
        document.getElementById('borrowModal').classList.remove('active');
    }

    async handleBorrowSubmit(e) {
        e.preventDefault();
        
        const bookId = document.getElementById('borrowBookId').value;
        const borrower = document.getElementById('borrowerName').value;
        const days = parseInt(document.getElementById('borrowDays').value);

        try {
            const response = await fetch(`${API_BASE}/api/borrow`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ book_id: parseInt(bookId), borrower, due_days: days })
            });

            if (response.ok) {
                this.showToast('借阅成功', 'success');
                this.closeBorrowModal();
                this.loadBooks();
                this.loadBorrowableBooks();
                this.loadActiveBorrows();
                this.loadStatistics();
                this.loadTopBooks();
            } else {
                const error = await response.json();
                this.showToast(error.error || '借阅失败', 'error');
            }
        } catch (error) {
            this.showToast('借阅失败', 'error');
        }
    }

    async returnBook(recordId) {
        try {
            const response = await fetch(`${API_BASE}/api/return`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ record_id: recordId })
            });

            if (response.ok) {
                this.showToast('归还成功', 'success');
                this.loadBooks();
                this.loadBorrowableBooks();
                this.loadActiveBorrows();
                this.loadBorrowHistory();
                this.loadStatistics();
            } else {
                const error = await response.json();
                this.showToast(error.error || '归还失败', 'error');
            }
        } catch (error) {
            this.showToast('归还失败', 'error');
        }
    }

    handleCSVImport(e) {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                const csv = event.target.result;
                const books = this.parseCSV(csv);
                
                if (books.length === 0) {
                    this.showToast('CSV文件为空或格式错误', 'error');
                    return;
                }

                this.importBooks(books);
            } catch (error) {
                this.showToast('解析CSV文件失败', 'error');
            }
        };
        reader.readAsText(file);
        e.target.value = '';
    }

    parseCSV(csv) {
        const lines = csv.trim().split('\n');
        if (lines.length < 2) return [];

        const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
        const books = [];

        for (let i = 1; i < lines.length; i++) {
            const values = lines[i].split(',').map(v => v.trim());
            const book = {};
            
            headers.forEach((header, index) => {
                if (header === 'title' || header === '书名') book.title = values[index] || '';
                if (header === 'author' || header === '作者') book.author = values[index] || '';
                if (header === 'isbn' || header === 'isbn') book.isbn = values[index] || `temp_${Date.now()}_${i}`;
                if (header === 'category' || header === '分类') book.category = values[index] || '';
                if (header === 'stock' || header === '库存') book.stock = parseInt(values[index]) || 0;
                if (header === 'cover_url' || header === '封面') book.cover_url = values[index] || '';
            });

            if (book.title && book.author) {
                books.push(book);
            }
        }

        return books;
    }

    async importBooks(books) {
        try {
            const response = await fetch(`${API_BASE}/api/books/batch`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ books })
            });

            const result = await response.json();
            
            if (response.ok) {
                let message = `成功导入 ${result.success} 本书籍`;
                if (result.skipped && result.skipped.length > 0) {
                    message += `，跳过 ${result.skipped.length} 条记录`;
                    console.log('Skipped records:', result.skipped);
                }
                this.showToast(message, result.success > 0 ? 'success' : 'error');
                this.loadBooks();
                this.loadCategories();
                this.loadStatistics();
            } else {
                this.showToast(result.error || '导入失败', 'error');
            }
        } catch (error) {
            this.showToast('导入失败', 'error');
        }
    }

    showToast(message, type = 'success') {
        const toast = document.getElementById('toast');
        toast.textContent = message;
        toast.className = `toast ${type} show`;
        
        setTimeout(() => {
            toast.classList.remove('show');
        }, 3000);
    }

    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    formatDate(dateString) {
        const date = new Date(dateString);
        return date.toLocaleDateString('zh-CN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit'
        });
    }
}

const app = new LibraryApp();
