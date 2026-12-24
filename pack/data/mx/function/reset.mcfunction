gamerule pvp false
kill @e[type=minecraft:arrow]
kill @e[type=minecraft:item]
scoreboard players set #state mxSys 0
scoreboard players set #ready mxSys 100
scoreboard players set #need mxSys 0
scoreboard players set #time mxSys 0
scoreboard players set #lock mxSys 0
scoreboard players set #wait mxSys 0
scoreboard players set #winner mxSys 0
execute as @a[tag=mxGame] run function mx:player/watch
team empty mxBlue
team empty mxRed
scoreboard players set Blue mxScore 0
scoreboard players set Red mxScore 0
scoreboard players operation Target mxScore = #limit mxSys
