"""Makes the desktop page from the phone's, so the two never drift apart."""
import sys
s=open('../assets/index.html').read()
def r(a,b):
    global s; assert a in s,a; s=s.replace(a,b,1)
nav=s[s.index('  <nav'):s.index('</nav>')+6]
r(nav+'\n','')
r('<main id="view"','<aside id="side"><h1>Runout</h1>\n'+nav+'\n<div class="sh">Playlists<button class="ib" data-act="new-list" aria-label="New playlist"><svg><use href="#i-plus"/></svg></button></div><div id="sidelists"></div></aside>\n<main id="view"')
r('href="app.css">','href="app.css">\n<link rel="stylesheet" href="desktop.css">\n<link rel="manifest" href="runout.webmanifest">\n<link rel="icon" href="icon.png">')
r('</defs>','<symbol id="i-vol" viewBox="0 0 24 24"><path d="M4 9.5v5h3.5L12 18.500V5.500L7.500 9.500zM15.500 9a4 4 0 0 1 0 6M18 6.500a7.500 7.500 0 0 1 0 11" class="s"/></symbol>\n<symbol id="i-mic" viewBox="0 0 24 24"><path d="M9 5.5a3 3 0 0 1 6 0V11M9 9v2a3 3 0 0 0 4.5 2.600M6 11a6 6 0 0 0 9.500 4.900M18 11a6 6 0 0 1-.6 2.600M12 17v3.500M4.500 4.500l15 15" class="s"/></symbol>\n</defs>')
r('<script src="lang.js">','<script>/*INFO*/</script>\n<script src="desktop.js"></script>\n<script src="space.js"></script>\n<script src="lang.js">')
r('<script src="more.js"></script>','<script src="more.js"></script>\n<script src="instrumental.js"></script>\n<script src="discord.js"></script>')
r('<script src="alarm.js"></script>','<script src="alarm.js"></script>\n<script src="mini.js"></script>')
open(sys.argv[1],'w').write(s)
