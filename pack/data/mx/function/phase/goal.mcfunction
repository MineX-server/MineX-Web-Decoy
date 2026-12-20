# Score once per team. Simultaneous goals replay the point.
scoreboard players set #goal mxSys 0
execute if entity @a[tag=mxScorer,team=mxBlue] run scoreboard players add #goal mxSys 1
execute if entity @a[tag=mxScorer,team=mxRed] run scoreboard players add #goal mxSys 2
execute if score #goal mxSys matches 1 run scoreboard players add Blue mxScore 1
execute if score #goal mxSys matches 2 run scoreboard players add Red mxScore 1
execute unless score #goal mxSys matches 3 run scoreboard players add @a[tag=mxScorer,limit=1,sort=arbitrary] mxGoals 1
title @a times 2 31 7
title @a subtitle [{score:{name:"Blue",objective:"mxScore"},color:"aqua"},{text:"    —    ",color:"white"},{score:{name:"Red",objective:"mxScore"},color:"red"}]
execute if score #goal mxSys matches 1 run title @a title {text:"Blue scores!",bold:true,color:"aqua"}
execute if score #goal mxSys matches 2 run title @a title {text:"Red scores!",bold:true,color:"red"}
execute if score #goal mxSys matches 3 run title @a title {text:"Dead heat!",bold:true,color:"yellow"}
execute if score #goal mxSys matches 3 run tellraw @a {text:"Simultaneous goals. Replay the point.",color:"yellow"}
execute unless score #goal mxSys matches 3 run tellraw @a [{text:"◆  ",color:"gold"},{selector:"@a[tag=mxScorer,limit=1]"},{text:" scored!   ",color:"gray"},{score:{name:"Blue",objective:"mxScore"},color:"aqua"},{text:" – ",color:"white"},{score:{name:"Red",objective:"mxScore"},color:"red"}]
execute as @a at @s run playsound minecraft:entity.experience_orb.pickup master @s ~ ~ ~ 1 1
execute if score Blue mxScore >= #limit mxSys run return run function mx:phase/finish
execute if score Red mxScore >= #limit mxSys run return run function mx:phase/finish
execute if score #time mxSys matches ..0 run return run function mx:phase/finish
function mx:phase/lock
