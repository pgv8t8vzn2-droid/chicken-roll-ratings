# Builds the website page (index.html) from the Claude artifact version (artifact/index.html).
# Run: python3 tools/build_site.py
import sys
import os
ROOT=os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src=os.path.join(ROOT,'artifact','index.html')
out=os.path.join(ROOT,'index.html')
s=open(src,encoding='utf-8').read()
def rep(a,b,n=1):
    global s
    assert s.count(a)==n,(a[:80],s.count(a))
    s=s.replace(a,b)
SITE="https://pgv8t8vzn2-droid.github.io/chicken-roll-ratings/"
DESC="Rate Irish chicken fillet rolls with your friends. Build your order, score the roll, pin the shop on the map and climb the leaderboard."
head=f'''<!doctype html>
<html lang="en-IE">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Chicken Roll Ratings</title>
<meta name="description" content="{DESC}">
<meta name="theme-color" content="#9c2716">
<meta property="og:type" content="website">
<meta property="og:title" content="Chicken Roll Ratings">
<meta property="og:description" content="{DESC}">
<meta property="og:url" content="{SITE}">
<meta property="og:image" content="{SITE}thumb.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="icon.svg" type="image/svg+xml">
'''
s=head+s[s.index('<link rel="preconnect"'):]
rep('</style>\n\n<header','[hidden]{display:none!important}\n</style>\n<link rel="stylesheet" href="site.css">\n</head>\n<body>\n\n<header')
assert s.rstrip().endswith('</script>')
s=s.rstrip()+'\n</body>\n</html>\n'
rep('<script>\n{','<script src="vendor/supabase-2.119.0.js"></script>\n<script src="backend.js"></script>\n<script>\n{\nconst PHOTO=window.PHOTO_BASE||"/_blob/";')
s=s.replace('"/_blob/${','"${PHOTO}${')
rep('p.src="/_blob/"+x.photo','p.src=PHOTO+x.photo')
rep('load("/_blob/"+x.photo)','load(PHOTO+x.photo)')
assert '/_blob/' not in s.replace('window.PHOTO_BASE||"/_blob/"','')
rep('const load=src=>new Promise(r=>{const im=new Image();im.onload','const load=src=>new Promise(r=>{const im=new Image();im.crossOrigin="anonymous";im.onload')
rep('const loadImg=src=>new Promise(r=>{const im=new Image();im.onload','const loadImg=src=>new Promise(r=>{const im=new Image();im.crossOrigin="anonymous";im.onload')
rep('$("msg").textContent="Sign in to claude.ai to save ratings.";return','$("msg").innerHTML=`<button type="button" class="linkbtn" onclick="openAuth(\'up\')">Sign in or create an account</button> to save ratings.`;return')
rep('state.db?"Start the conversation, or rate a roll and it\'ll appear here.":"Chat needs you signed in to claude.ai."','state.me?"Start the conversation, or rate a roll and it\'ll appear here.":"Sign in to join the chat."')
rep('if(!state.db){$("cmsg").textContent="Chat needs you signed in to claude.ai.";return}','if(!state.me){$("cmsg").innerHTML=`<button type="button" class="linkbtn" onclick="openAuth(\'in\')">Sign in</button> to join the chat.`;return}')
rep('if(!state.db){el.innerHTML=`<div class="sdone"><div><b>Swiping needs you signed in</b>Open this page signed in to claude.ai to swipe and comment.</div></div>`','if(!state.me){el.innerHTML=`<div class="sdone"><div><b>Swiping needs you signed in</b><button type="button" class="linkbtn" onclick="openAuth(\'in\')">Sign in</button> to swipe and comment.</div></div>`')
assert 'claude.ai' not in s, [l for l in s.splitlines() if 'claude.ai' in l][:3]
open(out,'w',encoding='utf-8').write(s)
print("ok",len(s))
