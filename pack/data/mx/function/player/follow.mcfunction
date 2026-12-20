# Spectators can only follow a participant.
execute if score @s mx matches 9 unless entity @a[tag=mxGame,team=mxBlue] run return run tellraw @s {text:"No blue players yet.",color:"aqua"}
execute if score @s mx matches 10 unless entity @a[tag=mxGame,team=mxRed] run return run tellraw @s {text:"No red players yet.",color:"red"}
tellraw @s {text:"Press Shift to detach or use /trigger mx set 4 for the wide shot.",color:"gray"}
execute if score @s mx matches 9 if entity @a[tag=mxGame,team=mxBlue,scores={mxSlot=1}] run return run spectate @a[tag=mxGame,team=mxBlue,scores={mxSlot=1},limit=1]
execute if score @s mx matches 10 if entity @a[tag=mxGame,team=mxRed,scores={mxSlot=1}] run return run spectate @a[tag=mxGame,team=mxRed,scores={mxSlot=1},limit=1]
execute if score @s mx matches 9 run spectate @a[tag=mxGame,team=mxBlue,limit=1]
execute if score @s mx matches 10 run spectate @a[tag=mxGame,team=mxRed,limit=1]
