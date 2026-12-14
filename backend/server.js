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
const PORT = process.env.PORT || 5000;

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

// ADMIN AUTHENTICATION MIDDLEWARE
async function verifyAdmin(req, res, next) {
    try {
        const authHeader = req.headers.authorization;

        if (!authHeader || !authHeader.startsWith("Bearer ")) {
            return res.status(401).json({
                message: "Authentication required"
            });
        }

        const token = authHeader.split(" ")[1];

        const { data, error } = await supabase.auth.getUser(token);

        if (error || !data.user) {
            return res.status(401).json({
                message: "Invalid authentication"
            });
        }

        if (
            data.user.email?.toLowerCase() !==
            process.env.ADMIN_EMAIL?.toLowerCase()
        ) {
            return res.status(403).json({
                message: "Admin access denied"
            });
        }

        req.adminUser = data.user;
        next();

    } catch (error) {
        console.error("Admin Authentication Error:", error.message);

        return res.status(500).json({
            message: "Authentication failed"
        });
    }
}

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

// Get all food products from Supabase
// ADD NEW PRODUCT (ADMIN ONLY)

app.post("/api/products", verifyAdmin, async (req, res) => {

    try {

        const {
            name,
            category,
            price,
            description,
            image,
            rating,
            badge,
            available
        } = req.body;

        if (!name || !category || !Number.isFinite(Number(price)) || Number(price) <= 0 || !image) {
            return res.status(400).json({
                message: "Please provide valid product details."
            });
        }

        const { data, error } = await supabase
            .from("products")
            .insert([{
                name,
                category,
                price: Number(price),
                description: description || "",
                image,
                rating: Number(rating) || 0,
                badge: badge || "",
                available: available !== false
            }])
            .select()
            .single();

        if (error) {
            throw error;
        }

        res.status(201).json({
            message: "Product added successfully!",
            product: data
        });

    } catch (error) {

        console.error("Add Product Error:", error.message);

        res.status(500).json({
            message: "Unable to add product."
        });

    }

});
// UPDATE PRODUCT (ADMIN ONLY)

app.put("/api/products/:id", verifyAdmin, async (req, res) => {

    try {

        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const {
            name,
            category,
            price,
            description,
            image,
            rating,
            badge,
            available
        } = req.body;

        if (!name || !category || !Number.isFinite(Number(price)) || Number(price) <= 0 || !image) {
            return res.status(400).json({
                message: "Please provide valid product details."
            });
        }

        const { data, error } = await supabase
            .from("products")
            .update({
                name,
                category,
                price: Number(price),
                description: description || "",
                image,
                rating: Number(rating) || 0,
                badge: badge || "",
                available: available === true
            })
            .eq("id", id)
            .select()
            .single();

        if (error) {
            throw error;
        }

        res.json({
            message: "Product updated successfully!",
            product: data
        });

    } catch (error) {

        console.error("Update Product Error:", error.message);

        res.status(500).json({
            message: "Unable to update product."
        });

    }

});
// DELETE PRODUCT (ADMIN ONLY)

app.delete("/api/products/:id", verifyAdmin, async (req, res) => {

    try {

        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const { data, error } = await supabase
            .from("products")
            .delete()
            .eq("id", id)
            .select()
            .single();

        if (error) {
            throw error;
        }

        res.json({
            message: "Product deleted successfully!",
            product: data
        });

    } catch (error) {

        console.error("Delete Product Error:", error.message);

        res.status(500).json({
            message: "Unable to delete product."
        });

    }

});
// UPDATE PRODUCT AVAILABILITY (ADMIN ONLY)

app.patch("/api/products/:id/availability", verifyAdmin, async (req, res) => {

    try {

        const id = Number(req.params.id);
        const { available } = req.body;

        if (!Number.isInteger(id) || id <= 0 || typeof available !== "boolean") {
            return res.status(400).json({
                message: "Invalid product ID or availability."
            });
        }

        const { data, error } = await supabase
            .from("products")
            .update({ available })
            .eq("id", id)
            .select()
            .single();

        if (error) {
            throw error;
        }

        res.json({
            message: available
                ? "Product is now available!"
                : "Product marked as out of stock!",
            product: data
        });

    } catch (error) {

        console.error("Availability Update Error:", error.message);

        res.status(500).json({
            message: "Unable to update availability."
        });

    }

});
app.get("/api/products", async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("products")
            .select("*")
            .order("id", { ascending: true });

        if (error) {
            throw error;
        }

        res.json(data);

    } catch (error) {
        console.error("Supabase Product Fetch Error:", error.message);

        res.status(500).json({
            message: "Unable to load food products"
        });
    }
});

// Get all orders from Supabase
app.get("/api/orders", verifyAdmin, async (req, res) => {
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

// UPDATE ORDER STATUS (ADMIN ONLY)
app.patch("/api/orders/:id/status", verifyAdmin, async (req, res) => {
    try {
        const { status } = req.body;
        const orderId = req.params.id;

        const allowedStatuses = [
            "Order Received",
            "Preparing",
            "Out for Delivery",
            "Delivered",
            "Cancelled"
        ];

        if (!allowedStatuses.includes(status)) {
            return res.status(400).json({
                message: "Invalid order status"
            });
        }

        // Find the order in Supabase
        const { data, error } = await supabase
            .from("orders")
            .select("order_data")
            .eq("id", orderId)
            .single();

        if (error || !data) {
            return res.status(404).json({
                message: "Order not found"
            });
        }

        // Update order status
        const updatedOrder = {
            ...data.order_data,
            status: status
        };

        const { error: updateError } = await supabase
            .from("orders")
            .update({
                order_data: updatedOrder
            })
            .eq("id", orderId);

        if (updateError) {
            throw updateError;
        }

        res.json({
            message: "Order status updated successfully",
            order: updatedOrder
        });

    } catch (error) {
        console.error("Order Status Update Error:", error.message);

        res.status(500).json({
            message: "Unable to update order status"
        });
    }
});
// TRACK ORDER (CUSTOMER)

// TRACK ORDER (CUSTOMER VERIFIED)

app.post("/api/orders/track", async (req, res) => {

    try {

        const { orderId, phone } = req.body;

        if (!orderId || !phone) {
            return res.status(400).json({
                message: "Order ID and phone number are required."
            });
        }

        const { data, error } = await supabase
            .from("orders")
            .select("order_data")
            .eq("id", String(orderId))
            .single();

        if (error || !data) {
            return res.status(404).json({
                message: "Invalid Order ID or phone number."
            });
        }

        const order = data.order_data;

        const savedPhone = String(order.customer.phone).replace(/\D/g, "");
        const enteredPhone = String(phone).replace(/\D/g, "");

        if (savedPhone !== enteredPhone) {
            return res.status(404).json({
                message: "Invalid Order ID or phone number."
            });
        }

        res.json({
            id: order.id,
            status: order.status,
            createdAt: order.createdAt,
            items: order.items,
            total: order.total
        });

    } catch (error) {

        console.error("Order Tracking Error:", error.message);

        res.status(500).json({
            message: "Unable to track order."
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

        // Verify products using Supabase and calculate total
const { data: products, error: productError } = await supabase
    .from("products")
    .select("*");

if (productError) {
    throw productError;
}

let calculatedTotal = 0;

const verifiedItems = items.map(item => {

    const product = products.find(
        p => p.id === Number(item.id)
    );

    const quantity = Number(item.quantity);

    if (!product || !Number.isInteger(quantity) || quantity <= 0) {
        throw new Error("Invalid product or quantity");
    }

    if (!product.available) {
        throw new Error(`${product.name} is currently out of stock.`);
    }

    const price = Number(product.price);

    calculatedTotal += price * quantity;

    return {
        id: product.id,
        name: product.name,
        price: price,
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
