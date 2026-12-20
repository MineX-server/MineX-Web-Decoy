execute if score #state mxSys matches 4 run return 0
scoreboard players set #state mxSys 4
scoreboard players set #wait mxSys 600
gamerule pvp false
kill @e[type=minecraft:arrow]
execute as @a[tag=mxGame] run function mx:player/freeze
tellraw @a {text:"Missing a player. There are 30 seconds to fill the slot.",color:"yellow"}
execute as @a[tag=!mxGame] run function mx:player/help
