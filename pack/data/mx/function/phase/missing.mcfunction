execute if score #blue mxSys = #need mxSys if score #red mxSys = #need mxSys run return run function mx:phase/lock
execute unless entity @a[tag=mxGame] run return run function mx:phase/close
scoreboard players remove #wait mxSys 1
execute if score #tick mxSys matches 0 run title @a actionbar [{text:"Paused   •   Blue ",color:"aqua"},{score:{name:"#blue",objective:"mxSys"}},{text:"    Red ",color:"red"},{score:{name:"#red",objective:"mxSys"}}]
execute if score #wait mxSys matches ..0 run function mx:phase/close
