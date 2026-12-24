execute unless score #state mxSys matches 0 run return fail
scoreboard players set #limit mxSys 5
function mx:reset
execute as @a run function mx:player/help
