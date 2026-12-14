const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
require("dotenv").config();

const nodemailer = require("nodemailer");
const { createClient } = require("@supabase/supabase-js");

// Supabase Configuration
const supabase = createClient(
    process.env.SUPABASE_URL,
    process.env.SUPABASE_SECRET_KEY
);

const app = express();
const PORT = 5000;

// Email configuration
const transporter = nodemailer.createTransport({
    service: "gmail",
    auth: {
        user: process.env.EMAIL_USER,
        pass: process.env.EMAIL_PASS
    }
});
transporter.verify()
    .then(() => {
        console.log("BYTE N BITE email service is ready!");
    })
    .catch((error) => {
        console.error("Email configuration error:", error.message);
    });

// Middleware
app.use(cors());
app.use(express.json());

// JSON database files
const productsFile = path.join(__dirname, "data", "products.json");

// Read JSON data
function readData(file) {
    return JSON.parse(fs.readFileSync(file, "utf8"));
}


// Home route
app.get("/", (req, res) => {
    res.send("BYTE N BITE Backend is Running!");
});

// Get all food products
app.get("/api/products", (req, res) => {
    try {
        const products = readData(productsFile);
        res.json(products);
    } catch (error) {
        res.status(500).json({
            message: "Unable to load food products"
        });
    }
});

// Get all orders from Supabase
app.get("/api/orders", async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("orders")
            .select("*")
            .order("created_at", { ascending: false });

        if (error) {
            throw error;
        }

        const orders = data.map(row => row.order_data);

        res.json(orders);

    } catch (error) {
        console.error("Supabase Order Fetch Error:", error.message);

        res.status(500).json({
            message: "Unable to load orders"
        });
    }
});

// Place a new order and send email notification
app.post("/api/orders", async (req, res) => {

    try {

        const {
            customerName,
            phone,
            address,
            paymentMethod,
            items
        } = req.body;

        if (
            !customerName ||
            !phone ||
            !address ||
            !paymentMethod ||
            !Array.isArray(items) ||
            items.length === 0
        ) {
            return res.status(400).json({
                message: "Please provide all order details"
            });
        }

        // Verify products and calculate total
        const products = readData(productsFile);
        let calculatedTotal = 0;

        const verifiedItems = items.map(item => {

            const product = products.find(
                p => p.id === Number(item.id)
            );

            const quantity = Number(item.quantity);

            if (!product || !Number.isInteger(quantity) || quantity <= 0) {
                throw new Error("Invalid product or quantity");
            }

            calculatedTotal += product.price * quantity;

            return {
                id: product.id,
                name: product.name,
                price: product.price,
                quantity
            };

        });

        const newOrder = {
    id: Date.now().toString(),
    customer: {
        name: customerName,
        phone,
        address
    },
    paymentMethod,
    items: verifiedItems,
    total: calculatedTotal,
    status: "Order Received",
    createdAt: new Date().toISOString()
};

// Save order to Supabase
const { error: databaseError } = await supabase
    .from("orders")
    .insert({
        id: newOrder.id,
        order_data: newOrder
    });

if (databaseError) {
    throw databaseError;
}

console.log("Order successfully saved to Supabase!");

        // Protect customer details when creating HTML
        const escapeHtml = (value) =>
            String(value).replace(/[&<>"']/g, char => ({
                "&": "&amp;",
                "<": "&lt;",
                ">": "&gt;",
                '"': "&quot;",
                "'": "&#39;"
            })[char]);

        const itemRows = verifiedItems.map(item => `
            <tr>
                <td>${escapeHtml(item.name)}</td>
                <td>${item.quantity}</td>
                <td>₹${item.price}</td>
                <td>₹${item.price * item.quantity}</td>
            </tr>
        `).join("");

        // Send order email
        let emailSent = false;

        try {

            await transporter.sendMail({

                from: `"BYTE N BITE Orders" <${process.env.EMAIL_USER}>`,

                to: process.env.ORDER_RECEIVER,

                subject: `New BYTE N BITE Order #${newOrder.id}`,

                html: `
                    <h2>🍔 New BYTE N BITE Order!</h2>

                    <h3>Order Details</h3>
                    <p><b>Order ID:</b> ${newOrder.id}</p>
                    <p><b>Date:</b> ${new Date(newOrder.createdAt).toLocaleString("en-IN")}</p>

                    <h3>Customer Details</h3>
                    <p><b>Name:</b> ${escapeHtml(customerName)}</p>
                    <p><b>Phone:</b> ${escapeHtml(phone)}</p>
                    <p><b>Address:</b> ${escapeHtml(address)}</p>
                    <p><b>Payment:</b> ${escapeHtml(paymentMethod)}</p>

                    <h3>Ordered Items</h3>

                    <table border="1" cellpadding="10" cellspacing="0">
                        <tr>
                            <th>Food</th>
                            <th>Quantity</th>
                            <th>Price</th>
                            <th>Subtotal</th>
                        </tr>
                        ${itemRows}
                    </table>

                    <h2>Total: ₹${calculatedTotal}</h2>

                    <p>Thank you for using BYTE N BITE!</p>
                `

            });

            emailSent = true;

            console.log("Order notification email sent!");

        } catch (mailError) {

            console.error("Order email failed:", mailError.message);

        }

        res.status(201).json({
            message: "Order placed successfully!",
            order: newOrder,
            emailSent
        });

    } catch (error) {

        console.error("Order Error:", error);

        res.status(500).json({
            message: "Unable to place order"
        });

    }

});


// Start server
app.listen(PORT, () => {
    console.log(`BYTE N BITE backend running at http://localhost:${PORT}`);
});
