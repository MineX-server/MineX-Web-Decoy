# An AI came in through a false door while a person played our own AI. Start again from zero.
function mx:phase/close
title @a times 5 60 15
title @a subtitle {text:"It thinks winning opens a website",color:"gray"}
title @a title {text:"An AI hacker is here",color:"red",bold:true}
execute as @a at @s run playsound minecraft:entity.wither.spawn master @s ~ ~ ~ 0.35 1.6
