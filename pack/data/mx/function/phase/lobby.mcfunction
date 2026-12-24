execute if score #tick mxSys matches 0 run title @a actionbar [{text:"Blue ",color:"aqua"},{score:{name:"#blue",objective:"mxSys"},color:"white"},{text:"    /trigger mx set 1  or  2    ",color:"yellow"},{score:{name:"#red",objective:"mxSys"},color:"white"},{text:" Red",color:"red"},{text:"   ◆  First to ",color:"gray"},{score:{name:"#limit",objective:"mxSys"},color:"gray"}]
execute if score #blue mxSys matches 0 run return run scoreboard players set #ready mxSys 100
execute unless score #blue mxSys = #red mxSys run return run scoreboard players set #ready mxSys 100
execute if score #size mxSys matches 1.. unless score #blue mxSys = #size mxSys run return run scoreboard players set #ready mxSys 100
scoreboard players remove #ready mxSys 1
execute if score #tick mxSys matches 0 run title @a actionbar {text:"Teams ready  •  Starting soon",color:"yellow"}
execute if score #ready mxSys matches ..0 run function mx:phase/start
