import json,http.server,psycopg2
c=psycopg2.connect(host='127.0.0.1',dbname='ivt',user='t',password='t');c.autocommit=True
class H(http.server.BaseHTTPRequestHandler):
    def log_message(s,*a):pass
    def do_POST(s):
        b=json.loads(s.rfile.read(int(s.headers['content-length'])));k=c.cursor();r=s.path.split('/')[-1]
        if r=='poll':
            p={x:b.get(x) for x in('ver','mic','id','phase','q','step','question','state','note','turns') if b.get(x) not in(None,'')};k.execute('select interview_poll(%s)',(json.dumps(p),))
        else:k.execute('select '+b['sql'])
        o=json.dumps(k.fetchone()[0]).encode();s.send_response(200);s.send_header('content-type','application/json');s.send_header('content-length',str(len(o)));s.end_headers();s.wfile.write(o)
http.server.ThreadingHTTPServer(('127.0.0.1',8999),H).serve_forever()
