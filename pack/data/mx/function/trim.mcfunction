# Allow six blocks up and six to either side of the bridge.
fill -21 71 -7 -21 86 7 air replace #mx:placed
fill 21 71 -7 21 86 7 air replace #mx:placed
fill -20 71 7 20 86 7 air replace #mx:placed
fill -20 71 -7 20 86 -7 air replace #mx:placed
fill -20 86 -6 20 86 6 air replace #mx:placed
fill -20 71 -6 20 71 6 air replace #mx:placed
# Keep the decorative terracotta clear.
fill -51 39 -10 -27 80 10 air replace #mx:placed
fill 27 39 -10 51 80 10 air replace #mx:placed
scoreboard players set @a[tag=mxGame] mxBuildA 0
scoreboard players set @a[tag=mxGame] mxBuildR 0
