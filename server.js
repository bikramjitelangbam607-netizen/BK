const http = require('node:http');
const { randomBytes } = require('node:crypto');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const page = readFileSync(join(__dirname, 'index.html'));
const rooms = new Map();
const WIDTH = 3680;
const platforms = [[580,730,319],[1000,1160,285],[1450,1600,320],[1800,1960,277],[2250,2420,318],[2610,2790,265],[3000,3190,314]];
const spawnPoints = [530,840,1090,1390,1680,1960,2230,2540,2810,3020,3210,3440];
const clamp = (n,a,b) => Math.max(a,Math.min(b,n));
const id = () => randomBytes(18).toString('hex');

function reset(room) {
  room.phase = 'lobby';
  room.shots = [];
  room.enemies = spawnPoints.map((x,i) => ({x,y:400,hp:i===11?18:3,boss:i===11,cool:30+i*5}));
  room.tick = 0;
  [...room.players.values()].forEach((p,i) => {
    Object.assign(p,{x:90+i*54,y:400,vy:0,hp:6,dir:1,cool:0,guard:0,keys:0,ready:false});
  });
}

function hit(p) {
  if (!p.guard && p.hp > 0) {
    p.hp--;
    p.guard = 48;
  }
}

function step(room) {
  if (room.phase !== 'play') return;
  const players = [...room.players.values()];
  if (players.length < 2) return;
  room.tick++;
  for (const p of players) {
    if (!p.hp) continue;
    const k = Date.now()-p.seen < 900 ? p.keys : 0;
    const dx = Number(Boolean(k&2))-Number(Boolean(k&1));
    p.x = clamp(p.x+dx*4.4,19,WIDTH-19);
    if (dx) p.dir = dx;
    const oldY = p.y;
    p.vy += .57;
    p.y += p.vy;
    const ground = platforms.find(([a,b,y]) => p.x>=a && p.x<=b && oldY<=y && p.y>=y);
    if (p.y>=400 || ground) {
      p.y = ground ? ground[2] : 400;
      p.vy = k&4 ? -11.8 : 0;
    }
    p.cool = Math.max(0,p.cool-1);
    p.guard = Math.max(0,p.guard-1);
    if ((k&8) && !p.cool) {
      room.shots.push({x:p.x+p.dir*20,y:p.y-26,v:p.dir*13,life:52,enemy:false});
      p.cool = 8;
    }
  }
  for (const enemy of room.enemies) {
    const target = players.filter(p=>p.hp).sort((a,b)=>Math.abs(a.x-enemy.x)-Math.abs(b.x-enemy.x))[0];
    if (!target || Math.abs(target.x-enemy.x)>560) continue;
    const dir = Math.sign(target.x-enemy.x);
    if (!enemy.boss && Math.abs(target.x-enemy.x)>100) enemy.x += dir*1.15;
    if (Math.abs(target.x-enemy.x)<27 && target.y>enemy.y-40) hit(target);
    if (--enemy.cool<=0) {
      room.shots.push({x:enemy.x+dir*16,y:enemy.y-22,v:dir*(enemy.boss?6.4:4.6),life:115,enemy:true});
      enemy.cool = enemy.boss?25:78;
    }
  }
  for (const shot of room.shots) {
    shot.x+=shot.v;
    shot.life--;
    if (shot.enemy) {
      const target = players.find(p=>p.hp && Math.abs(shot.x-p.x)<14 && shot.y<p.y && shot.y>p.y-41);
      if (target) { hit(target); shot.life=0; }
    } else {
      const target = room.enemies.find(e=>e.hp>0 && Math.abs(shot.x-e.x)<(e.boss?29:16) && shot.y<e.y && shot.y>e.y-(e.boss?68:34));
      if (target) { target.hp--; shot.life=0; }
    }
  }
  room.shots=room.shots.filter(s=>s.life>0 && s.x>0 && s.x<WIDTH);
  room.enemies=room.enemies.filter(e=>e.hp>0);
  if (players.every(p=>!p.hp)) room.phase='lost';
  else if (!room.enemies.length && players.every(p=>!p.hp||p.x>WIDTH-150)) room.phase='won';
}

function send(res,status,body) {
  res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});
  res.end(JSON.stringify(body));
}

async function json(req) {
  let raw='';
  for await (const chunk of req) {
    raw+=chunk;
    if (raw.length>1024) throw Error('Request too large');
  }
  return JSON.parse(raw);
}

const server = http.createServer(async (req,res) => {
  const path = new URL(req.url,'http://localhost').pathname;
  if (req.method==='GET' && path==='/') {
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-cache'});
    return res.end(page);
  }
  if (req.method==='GET' && path==='/health') return send(res,200,{ok:true});
  if (req.method!=='POST' || !['/room','/sync','/leave'].includes(path)) return send(res,404,{error:'Page unavailable'});
  try {
    const body = await json(req);
    if (path==='/room') {
      const code = body.code ? String(body.code).toUpperCase() : randomBytes(8).toString('hex').toUpperCase();
      let room=rooms.get(code);
      if (body.code && !room) return send(res,404,{error:'Room expired or unavailable.'});
      if (!room) {
        if (rooms.size>=128) return send(res,503,{error:'All rooms are in use. Try again shortly.'});
        room={players:new Map()};
        rooms.set(code,room);
      }
      if (room.players.size>=2) return send(res,409,{error:'This room already has two players.'});
      const token=id();
      const slot=room.players.size ? 1-[...room.players.values()][0].slot : 0;
      room.players.set(token,{slot,seen:Date.now()});
      reset(room);
      return send(res,200,{code,token,slot,platforms,width:WIDTH});
    }
    const room=rooms.get(body.code);
    const p=room?.players.get(body.token);
    if (!p) return send(res,404,{error:'Your session expired. Rejoin the room to play.'});
    if (path==='/leave') {
      room.players.delete(body.token);
      if (room.players.size) reset(room);
      else rooms.delete(body.code);
      return send(res,200,{ok:true});
    }
    p.seen=Date.now();
    p.keys=Number.isInteger(body.keys) ? body.keys&15 : 0;
    if (body.ready===true && room.phase!=='play') {
      if (room.phase!=='lobby') reset(room);
      p.ready=true;
    }
    if (room.phase==='lobby' && room.players.size===2 && [...room.players.values()].every(player=>player.ready)) room.phase='play';
    const players=[...room.players.values()].map(({x,y,dir,hp,slot,ready,guard})=>({x,y,dir,hp,slot,ready,guard}));
    return send(res,200,{phase:room.phase,players,enemies:room.enemies,shots:room.shots,tick:room.tick});
  } catch {
    if (!res.headersSent && !res.destroyed) send(res,400,{error:'Invalid request.'});
  }
});

setInterval(() => {
  const now=Date.now();
  for (const [code,room] of rooms) {
    let changed=false;
    for (const [token,p] of room.players) {
      if (now-p.seen>45000) { room.players.delete(token); changed=true; }
    }
    if (!room.players.size) rooms.delete(code);
    else if (changed) reset(room);
    else step(room);
  }
},1000/45).unref();

server.listen(Number(process.env.PORT)||8080,'0.0.0.0',()=>console.log('Emberline listening on port '+server.address().port));
