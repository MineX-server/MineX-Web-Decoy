gamerule pvp false
scoreboard players set #state mxSys 1
scoreboard players set #lock mxSys 60
kill @e[type=minecraft:arrow]
tag @a remove mxScorer
execute as @a[tag=mxGame] run function mx:player/freeze
