export async function readWorldClock(db){
  if(!db)return null;
  return await db.prepare('SELECT minute,set_at AS setAt FROM shared_world_clock WHERE id = 1').bind().first()??null;
}

export async function setWorldClock(db,minute,tokenHash,now){
  // Recheck the session in the write so a concurrent sign-out cannot authorize it.
  return await db.prepare(`INSERT INTO shared_world_clock(id,minute,set_at)
    SELECT 1,?,? WHERE EXISTS (SELECT 1 FROM road_editor_sessions WHERE token = ? AND expires > ?)
    ON CONFLICT(id) DO UPDATE SET minute=excluded.minute,set_at=MAX(excluded.set_at,shared_world_clock.set_at+1)
    RETURNING minute,set_at AS setAt`).bind(minute,now,tokenHash,now).first()??null;
}
