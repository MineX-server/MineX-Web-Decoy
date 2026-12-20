execute unless loaded -60 80 -16 run return run schedule function mx:prepare 1s replace
execute unless loaded 59 80 18 run return run schedule function mx:prepare 1s replace
execute unless loaded 59 80 -16 run return run schedule function mx:prepare 1s replace
execute unless loaded -60 80 18 run return run schedule function mx:prepare 1s replace
function mx:arena
function mx:erase
function mx:reset
tag @a remove mxHere
data modify storage mx:match ready set value 1b
