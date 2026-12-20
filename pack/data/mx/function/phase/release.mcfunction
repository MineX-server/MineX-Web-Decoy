execute as @a[tag=mxGame] run function mx:player/spawn
execute as @a[tag=mxGame] run function mx:player/equip
gamerule pvp true
scoreboard players set #state mxSys 2
title @a times 0 10 5
title @a title {text:"Go!",color:"green",bold:true}
execute as @a at @s run playsound minecraft:block.note_block.pling master @s ~ ~ ~ 0.65 1.8
function mx:hud
