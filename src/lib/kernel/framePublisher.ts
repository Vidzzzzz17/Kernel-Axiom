/** Coalesce visual-only token updates, never delay approval/status/Stop updates. */
export function createFramePublisher(publish:()=>void, schedule:(cb:()=>void)=>number, cancel:(id:number)=>void) {
  let pending:number|null=null, closed=false;
  const clear=()=>{if(pending!==null){cancel(pending);pending=null;}};
  return {
    queue(){if(closed||pending!==null)return;pending=schedule(()=>{pending=null;if(!closed)publish();});},
    immediate(){if(closed)return;clear();publish();},
    close(){closed=true;clear();},
  };
}
