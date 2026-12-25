execute unless entity @s[tag=mxSeat] run return run tellraw @s {text:"This seat is taken. Use /arenas to find a free one.",color:"yellow"}
execute if entity @s[tag=mxGame] run return run tellraw @s {text:"You already have a team. Use /trigger mx set 3 to leave.",color:"yellow"}
execute unless score #state mxSys matches 0 unless score #state mxSys matches 4 unless score @s mx matches 2 run return run tellraw @s {text:"Match in progress. You can watch until the next round.",color:"gray"}
function mx:roster
scoreboard players operation #cap mxSys = #size mxSys
execute if score #cap mxSys matches 0 run scoreboard players set #cap mxSys 4
execute if score #state mxSys matches 4 run scoreboard players operation #cap mxSys = #need mxSys
# Defenders may join a running match. Only the end of one keeps them out.
execute if score #state mxSys matches 3 run return run scoreboard players set @s mx 0
execute if score @s mx matches 2 run scoreboard players set #cap mxSys 4
execute if score @s mx matches 1 if score #blue mxSys >= #cap mxSys run return run tellraw @s {text:"Blue is full.",color:"yellow"}
execute if score @s mx matches 2 if score #red mxSys >= #cap mxSys run return run tellraw @s {text:"Red is full.",color:"yellow"}
spectate
execute if score @s mx matches 1 run team join mxBlue @s
execute if score @s mx matches 2 run team join mxRed @s
execute if entity @s[team=mxBlue] run function mx:team/blue
execute if entity @s[team=mxRed] run function mx:team/red
tag @s add mxGame
function mx:player/freeze
execute if score #state mxSys matches 2 run function mx:player/equip
scoreboard players set #ready mxSys 100
tellraw @a [{selector:"@s"},{text:" joined the match.",color:"gray"}]
