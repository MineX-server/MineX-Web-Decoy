# Run only after explicit installation in a fresh instance.
execute if data storage mx:match {ready:1b} run function mx:run
