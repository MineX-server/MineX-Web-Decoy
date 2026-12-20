scoreboard players set #state mxSys 3
scoreboard players set #wait mxSys 160
scoreboard players set #winner mxSys 0
execute if score Blue mxScore > Red mxScore run scoreboard players set #winner mxSys 1
execute if score Red mxScore > Blue mxScore run scoreboard players set #winner mxSys 2
gamerule pvp false
kill @e[type=minecraft:arrow]
execute as @a[tag=mxGame] run function mx:player/freeze
title @a times 6 88 12
title @a subtitle [{score:{name:"Blue",objective:"mxScore"},color:"aqua"},{text:"    —    ",color:"white"},{score:{name:"Red",objective:"mxScore"},color:"red"}]
execute if score #winner mxSys matches 0 run title @a title {text:"Draw",color:"yellow",bold:true}
execute if score #winner mxSys matches 1 run title @a title {text:"Blue wins",color:"aqua",bold:true}
execute if score #winner mxSys matches 2 run title @a title {text:"Red wins",color:"red",bold:true}
execute as @a at @s run playsound minecraft:entity.player.levelup master @s ~ ~ ~ 0.8 1
tellraw @a [{text:"Final score    ",color:"gold"},{score:{name:"Blue",objective:"mxScore"},color:"aqua"},{text:" – ",color:"white"},{score:{name:"Red",objective:"mxScore"},color:"red"}]
function mx:phase/score
