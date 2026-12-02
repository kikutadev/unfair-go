from http.server import ThreadingHTTPServer,SimpleHTTPRequestHandler
import os
from pathlib import Path
class H(SimpleHTTPRequestHandler):
  def end_headers(self):
    self.send_header('Cross-Origin-Opener-Policy','same-origin')
    self.send_header('Cross-Origin-Embedder-Policy','require-corp')
    self.send_header('Cross-Origin-Resource-Policy','same-origin')
    super().end_headers()
if __name__=='__main__':
  os.chdir(os.environ.get('UNFAIR_GO_DOCROOT', str(Path(__file__).resolve().parent.parent / 'public')))
  ThreadingHTTPServer(('127.0.0.1',int(os.environ.get('PORT','4178'))),H).serve_forever()
