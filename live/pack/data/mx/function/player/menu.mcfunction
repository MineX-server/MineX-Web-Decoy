execute if score @s mxWait matches 1.. run return run scoreboard players set @s mx 0
scoreboard players set @s mxWait 8
execute if score @s mx matches 1..2 run function mx:team/choose
execute if score @s mx matches 3 unless entity @s[tag=mxSeat] run function mx:player/watch
execute if score @s mx matches 4..8 unless entity @s[tag=mxGame] run spectate
execute if score @s mx matches 4 unless entity @s[tag=mxGame] run tp @s 0.5 102 55.5 180 24
execute if score @s mx matches 5 unless entity @s[tag=mxGame] run tp @s -13 88 16.5 -140 20
execute if score @s mx matches 6 unless entity @s[tag=mxGame] run tp @s 0.5 83 9.5 180 14
execute if score @s mx matches 7 unless entity @s[tag=mxGame] run tp @s -39.8 81.05 -2.8 48 25
execute if score @s mx matches 8 unless entity @s[tag=mxGame] run tp @s 40.8 81.05 3.8 -132 25
execute if score @s mx matches 9..10 unless entity @s[tag=mxGame] run function mx:player/follow
execute unless score @s mx matches 1..10 run function mx:player/help
scoreboard players set @s mx 0
