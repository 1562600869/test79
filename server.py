#!/usr/bin/env python3
import json
import sqlite3
import os
import re
from http.server import HTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse, parse_qs
from datetime import datetime, timedelta

ISBN_PATTERN = re.compile(r'^\d{10}$|^\d{13}$')

DB_NAME = 'library.db'

def init_db():
    conn = sqlite3.connect(DB_NAME)
    c = conn.cursor()
    
    c.execute('''
        CREATE TABLE IF NOT EXISTS books (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            title TEXT NOT NULL,
            author TEXT NOT NULL,
            isbn TEXT UNIQUE,
            category TEXT,
            stock INTEGER DEFAULT 0,
            cover_url TEXT,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
    ''')
    
    c.execute('''
        CREATE TABLE IF NOT EXISTS borrow_records (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            book_id INTEGER NOT NULL,
            borrower TEXT NOT NULL,
            borrow_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            due_date TIMESTAMP NOT NULL,
            return_date TIMESTAMP,
            FOREIGN KEY (book_id) REFERENCES books (id)
        )
    ''')
    
    conn.commit()
    conn.close()

def get_db_connection():
    conn = sqlite3.connect(DB_NAME)
    conn.row_factory = sqlite3.Row
    return conn

class LibraryHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path
        params = parse_qs(parsed.query)
        
        routes = {
            '/api/books': self.handle_get_books,
            '/api/books/': self.handle_get_book,
            '/api/borrow-records': self.handle_get_borrow_records,
            '/api/statistics': self.handle_get_statistics,
            '/api/top-books': self.handle_get_top_books
        }
        
        if path.startswith('/api/books/') and path != '/api/books':
            handler = routes.get('/api/books/')
        else:
            handler = routes.get(path)
        
        if handler:
            handler(params)
        else:
            self.serve_static(path)
    
    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        
        routes = {
            '/api/books': self.handle_add_book,
            '/api/books/batch': self.handle_batch_add_books,
            '/api/borrow': self.handle_borrow_book,
            '/api/return': self.handle_return_book
        }
        
        handler = routes.get(path)
        if handler:
            handler()
        else:
            self.send_error(404, 'Not Found')
    
    def do_PUT(self):
        parsed = urlparse(self.path)
        path = parsed.path
        
        if path.startswith('/api/books/'):
            self.handle_update_book(path.split('/')[-1])
        else:
            self.send_error(404, 'Not Found')
    
    def do_DELETE(self):
        parsed = urlparse(self.path)
        path = parsed.path
        
        if path.startswith('/api/books/'):
            self.handle_delete_book(path.split('/')[-1])
        else:
            self.send_error(404, 'Not Found')
    
    def send_json(self, data, status=200):
        self.send_response(status)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Access-Control-Allow-Origin', '*')
        self.end_headers()
        self.wfile.write(json.dumps(data, ensure_ascii=False, default=str).encode('utf-8'))
    
    def get_json_body(self):
        content_length = int(self.headers.get('Content-Length', 0))
        body = self.rfile.read(content_length).decode('utf-8')
        return json.loads(body)
    
    def serve_static(self, path):
        if path == '/':
            path = '/index.html'
        
        static_dir = os.path.join(os.path.dirname(__file__), 'static')
        file_path = os.path.join(static_dir, path.lstrip('/'))
        
        if os.path.exists(file_path) and os.path.isfile(file_path):
            with open(file_path, 'rb') as f:
                content = f.read()
            
            content_types = {
                '.html': 'text/html',
                '.css': 'text/css',
                '.js': 'application/javascript',
                '.png': 'image/png',
                '.jpg': 'image/jpeg',
                '.gif': 'image/gif'
            }
            
            ext = os.path.splitext(file_path)[1]
            content_type = content_types.get(ext, 'application/octet-stream')
            
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.end_headers()
            self.wfile.write(content)
        else:
            self.send_error(404, 'File Not Found')
    
    def handle_get_books(self, params):
        conn = get_db_connection()
        c = conn.cursor()
        
        search = params.get('search', [None])[0]
        category = params.get('category', [None])[0]
        
        query = 'SELECT * FROM books WHERE 1=1'
        query_params = []
        
        if search:
            query += ' AND (title LIKE ? OR author LIKE ? OR isbn LIKE ?)'
            query_params.extend([f'%{search}%', f'%{search}%', f'%{search}%'])
        
        if category:
            query += ' AND category = ?'
            query_params.append(category)
        
        query += ' ORDER BY created_at DESC'
        
        c.execute(query, query_params)
        books = [dict(row) for row in c.fetchall()]
        conn.close()
        self.send_json(books)
    
    def handle_get_book(self, params):
        book_id = self.path.split('/')[-1]
        conn = get_db_connection()
        c = conn.cursor()
        c.execute('SELECT * FROM books WHERE id = ?', (book_id,))
        book = c.fetchone()
        conn.close()
        
        if book:
            self.send_json(dict(book))
        else:
            self.send_json({'error': 'Book not found'}, 404)
    
    def handle_add_book(self):
        data = self.get_json_body()
        required_fields = ['title', 'author', 'isbn', 'category', 'stock']
        
        if not all(field in data for field in required_fields):
            self.send_json({'error': 'Missing required fields'}, 400)
            return
        
        conn = get_db_connection()
        c = conn.cursor()
        
        try:
            c.execute('''
                INSERT INTO books (title, author, isbn, category, stock, cover_url)
                VALUES (?, ?, ?, ?, ?, ?)
            ''', (data['title'], data['author'], data['isbn'], 
                  data['category'], data['stock'], data.get('cover_url', '')))
            conn.commit()
            book_id = c.lastrowid
            c.execute('SELECT * FROM books WHERE id = ?', (book_id,))
            book = dict(c.fetchone())
            self.send_json(book, 201)
        except sqlite3.IntegrityError:
            self.send_json({'error': 'ISBN already exists'}, 400)
        finally:
            conn.close()
    
    def handle_batch_add_books(self):
        data = self.get_json_body()
        books = data.get('books', [])
        
        if not books:
            self.send_json({'error': 'No books provided'}, 400)
            return
        
        conn = get_db_connection()
        c = conn.cursor()
        success_count = 0
        skipped = []
        
        for i, book in enumerate(books):
            isbn = book.get('isbn', '').strip()
            if not ISBN_PATTERN.match(isbn):
                skipped.append(f'Row {i+1}: Invalid ISBN format - must be 10 or 13 digits')
                continue
            
            try:
                c.execute('''
                    INSERT INTO books (title, author, isbn, category, stock, cover_url)
                    VALUES (?, ?, ?, ?, ?, ?)
                ''', (book.get('title', ''), book.get('author', ''), isbn,
                      book.get('category', ''), book.get('stock', 0), book.get('cover_url', '')))
                success_count += 1
            except Exception as e:
                skipped.append(f'Row {i+1}: {str(e)}')
        
        conn.commit()
        conn.close()
        
        self.send_json({'success': success_count, 'skipped': skipped})
    
    def handle_update_book(self, book_id):
        data = self.get_json_body()
        conn = get_db_connection()
        c = conn.cursor()
        
        fields = []
        values = []
        for field in ['title', 'author', 'isbn', 'category', 'stock', 'cover_url']:
            if field in data:
                fields.append(f'{field} = ?')
                values.append(data[field])
        
        if not fields:
            self.send_json({'error': 'No fields to update'}, 400)
            conn.close()
            return
        
        values.append(book_id)
        query = f'UPDATE books SET {", ".join(fields)} WHERE id = ?'
        
        c.execute(query, values)
        conn.commit()
        
        if c.rowcount > 0:
            c.execute('SELECT * FROM books WHERE id = ?', (book_id,))
            book = dict(c.fetchone())
            self.send_json(book)
        else:
            self.send_json({'error': 'Book not found'}, 404)
        
        conn.close()
    
    def handle_delete_book(self, book_id):
        conn = get_db_connection()
        c = conn.cursor()
        
        c.execute('SELECT * FROM borrow_records WHERE book_id = ? AND return_date IS NULL', (book_id,))
        if c.fetchone():
            self.send_json({'error': 'Cannot delete book with active borrow records'}, 400)
            conn.close()
            return
        
        c.execute('DELETE FROM books WHERE id = ?', (book_id,))
        conn.commit()
        
        if c.rowcount > 0:
            self.send_json({'message': 'Book deleted'})
        else:
            self.send_json({'error': 'Book not found'}, 404)
        
        conn.close()
    
    def handle_get_borrow_records(self, params):
        conn = get_db_connection()
        c = conn.cursor()
        
        borrower = params.get('borrower', [None])[0]
        book_title = params.get('book_title', [None])[0]
        active_only = params.get('active_only', [None])[0]
        
        query = '''
            SELECT br.*, b.title, b.author, b.isbn
            FROM borrow_records br
            JOIN books b ON br.book_id = b.id
            WHERE 1=1
        '''
        query_params = []
        
        if borrower:
            query += ' AND br.borrower LIKE ?'
            query_params.append(f'%{borrower}%')
        
        if book_title:
            query += ' AND b.title LIKE ?'
            query_params.append(f'%{book_title}%')
        
        if active_only == 'true':
            query += ' AND br.return_date IS NULL'
        
        query += ' ORDER BY br.borrow_date DESC'
        
        c.execute(query, query_params)
        records = [dict(row) for row in c.fetchall()]
        
        now = datetime.now().isoformat()
        for record in records:
            if record['return_date'] is None and record['due_date'] < now:
                record['overdue'] = True
            else:
                record['overdue'] = False
        
        conn.close()
        self.send_json(records)
    
    def handle_borrow_book(self):
        data = self.get_json_body()
        required_fields = ['book_id', 'borrower', 'due_days']
        
        if not all(field in data for field in required_fields):
            self.send_json({'error': 'Missing required fields'}, 400)
            return
        
        book_id = data['book_id']
        borrower = data['borrower']
        due_days = data['due_days']
        
        conn = get_db_connection()
        c = conn.cursor()
        
        c.execute('UPDATE books SET stock = stock - 1 WHERE id = ? AND stock > 0', (book_id,))
        if c.rowcount != 1:
            conn.close()
            self.send_json({'error': 'Book not found or out of stock'}, 400)
            return
        
        due_date = (datetime.now() + timedelta(days=due_days)).isoformat()
        
        c.execute('''
            INSERT INTO borrow_records (book_id, borrower, due_date)
            VALUES (?, ?, ?)
        ''', (book_id, borrower, due_date))
        
        conn.commit()
        record_id = c.lastrowid
        
        c.execute('''
            SELECT br.*, b.title, b.author
            FROM borrow_records br
            JOIN books b ON br.book_id = b.id
            WHERE br.id = ?
        ''', (record_id,))
        record = dict(c.fetchone())
        
        conn.close()
        self.send_json(record, 201)
    
    def handle_return_book(self):
        data = self.get_json_body()
        
        if 'record_id' not in data:
            self.send_json({'error': 'Missing record_id'}, 400)
            return
        
        record_id = data['record_id']
        return_date = datetime.now().isoformat()
        
        conn = get_db_connection()
        c = conn.cursor()
        
        c.execute('SELECT * FROM borrow_records WHERE id = ?', (record_id,))
        record = c.fetchone()
        
        if not record:
            conn.close()
            self.send_json({'error': 'Borrow record does not exist'}, 400)
            return
        
        if record['return_date'] is not None:
            conn.close()
            self.send_json({'error': 'Book has already been returned'}, 400)
            return
        
        c.execute('UPDATE borrow_records SET return_date = ? WHERE id = ?', (return_date, record_id))
        c.execute('UPDATE books SET stock = stock + 1 WHERE id = ?', (record['book_id'],))
        
        conn.commit()
        
        c.execute('''
            SELECT br.*, b.title, b.author
            FROM borrow_records br
            JOIN books b ON br.book_id = b.id
            WHERE br.id = ?
        ''', (record_id,))
        updated_record = dict(c.fetchone())
        
        conn.close()
        self.send_json(updated_record)
    
    def handle_get_statistics(self, params):
        conn = get_db_connection()
        c = conn.cursor()
        
        c.execute('SELECT COUNT(*) as total, SUM(stock) as total_stock FROM books')
        books_stats = dict(c.fetchone())
        
        c.execute('SELECT COUNT(*) as borrowed FROM borrow_records WHERE return_date IS NULL')
        borrowed = dict(c.fetchone())['borrowed']
        
        now = datetime.now().isoformat()
        c.execute('SELECT COUNT(*) as overdue FROM borrow_records WHERE return_date IS NULL AND due_date < ?', (now,))
        overdue = dict(c.fetchone())['overdue']
        
        conn.close()
        
        self.send_json({
            'total_books': books_stats['total'] or 0,
            'total_stock': books_stats['total_stock'] or 0,
            'borrowed': borrowed or 0,
            'overdue': overdue or 0
        })
    
    def handle_get_top_books(self, params):
        conn = get_db_connection()
        c = conn.cursor()
        
        c.execute('''
            SELECT b.id, b.title, b.author, COUNT(br.id) as borrow_count
            FROM books b
            LEFT JOIN borrow_records br ON b.id = br.book_id
            GROUP BY b.id
            ORDER BY borrow_count DESC
            LIMIT 10
        ''')
        
        top_books = [dict(row) for row in c.fetchall()]
        conn.close()
        self.send_json(top_books)

def run(server_class=HTTPServer, handler_class=LibraryHandler, port=8000):
    server_address = ('', port)
    httpd = server_class(server_address, handler_class)
    print(f'Starting library server on port {port}...')
    print(f'Open http://localhost:{port} in your browser')
    httpd.serve_forever()

if __name__ == '__main__':
    init_db()
    
    static_dir = os.path.join(os.path.dirname(__file__), 'static')
    os.makedirs(static_dir, exist_ok=True)
    
    run()
