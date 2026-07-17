import express from "express"
import { serve } from "inngest/express";
import { Inngest } from "inngest";
import { functions,inngest} from "./src/inngest/index.js"

const app = express()
app.use(express.json())
app.listen(3000,()=>{
    console.log("App is listening on port 3000")
})
app.get('/',()=>{
    console.log("Hello World")
})


// Create a client to send and receive events
app.use("/api/inngest", serve({ client: inngest, functions }));

// Create an empty array where we'll export future Inngest functions