import express from "express";
import { httpServerHandler } from "cloudflare:node";
import { env } from "cloudflare:workers";
import { createClient } from "@supabase/supabase-js";

const app = express();
// CORS CONFIGURATION
app.use((req, res, next) => {
    res.header("Access-Control-Allow-Origin", "https://byte-n-bite.pages.dev");
    res.header("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.header("Access-Control-Allow-Headers", "Content-Type, Authorization");

    if (req.method === "OPTIONS") {
        return res.sendStatus(204);
    }

    next();
});

app.use(express.json());

const supabase = createClient(
    env.SUPABASE_URL,
    env.SUPABASE_SECRET_KEY
);

// ADMIN AUTHENTICATION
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

        if (
            error ||
            !data.user ||
            data.user.email?.toLowerCase() !==
            env.ADMIN_EMAIL?.toLowerCase()
        ) {
            return res.status(403).json({
                message: "Admin access denied"
            });
        }

        req.adminUser = data.user;
        next();

    } catch (error) {
        console.error("Admin Authentication Error:", error);

        return res.status(500).json({
            message: "Authentication failed"
        });
    }
}

app.get("/", (req, res) => {
    res.send("BYTE N BITE Backend is Running!");
});
// GET ALL PRODUCTS
app.get("/api/products", async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("products")
            .select("*")
            .order("id", { ascending: true });

        if (error) throw error;

        res.json(data);

    } catch (error) {
        console.error("Product Fetch Error:", error);

        res.status(500).json({
            message: "Unable to load food products"
        });
    }
});

// ADD PRODUCT
app.post("/api/products", verifyAdmin, async (req, res) => {
    try {
        const {
            name, category, price, description,
            image, rating, badge, available
        } = req.body;

        if (!name || !category || !Number.isFinite(Number(price)) ||
            Number(price) <= 0 || !image) {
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

        if (error) throw error;

        res.status(201).json({
            message: "Product added successfully!",
            product: data
        });

    } catch (error) {
        console.error("Add Product Error:", error);

        res.status(500).json({
            message: "Unable to add product."
        });
    }
});

// UPDATE PRODUCT
app.put("/api/products/:id", verifyAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({
                message: "Invalid product ID."
            });
        }

        const {
            name, category, price, description,
            image, rating, badge, available
        } = req.body;

        if (!name || !category || !Number.isFinite(Number(price)) ||
            Number(price) <= 0 || !image) {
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

        if (error) throw error;

        res.json({
            message: "Product updated successfully!",
            product: data
        });

    } catch (error) {
        console.error("Update Product Error:", error);

        res.status(500).json({
            message: "Unable to update product."
        });
    }
});

// DELETE PRODUCT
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

        if (error) throw error;

        res.json({
            message: "Product deleted successfully!",
            product: data
        });

    } catch (error) {
        console.error("Delete Product Error:", error);

        res.status(500).json({
            message: "Unable to delete product."
        });
    }
});

// UPDATE PRODUCT AVAILABILITY
app.patch("/api/products/:id/availability", verifyAdmin, async (req, res) => {
    try {
        const id = Number(req.params.id);
        const { available } = req.body;

        if (!Number.isInteger(id) || id <= 0 ||
            typeof available !== "boolean") {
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

        if (error) throw error;

        res.json({
            message: available
                ? "Product is now available!"
                : "Product marked as out of stock!",
            product: data
        });

    } catch (error) {
        console.error("Availability Update Error:", error);

        res.status(500).json({
            message: "Unable to update availability."
        });
    }
});
// GET ALL ORDERS (ADMIN ONLY)
app.get("/api/orders", verifyAdmin, async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("orders")
            .select("*")
            .order("created_at", { ascending: false });

        if (error) throw error;

        res.json(data.map(row => row.order_data));

    } catch (error) {
        console.error("Order Fetch Error:", error);

        res.status(500).json({
            message: "Unable to load orders"
        });
    }
});

// UPDATE ORDER STATUS (ADMIN ONLY)
app.patch("/api/orders/:id/status", verifyAdmin, async (req, res) => {
    try {
        const { status } = req.body;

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

        const { data, error } = await supabase
            .from("orders")
            .select("order_data")
            .eq("id", req.params.id)
            .single();

        if (error || !data) {
            return res.status(404).json({
                message: "Order not found"
            });
        }

        const updatedOrder = {
            ...data.order_data,
            status
        };

        const { error: updateError } = await supabase
            .from("orders")
            .update({ order_data: updatedOrder })
            .eq("id", req.params.id);

        if (updateError) throw updateError;

        res.json({
            message: "Order status updated successfully",
            order: updatedOrder
        });

    } catch (error) {
        console.error("Order Status Error:", error);

        res.status(500).json({
            message: "Unable to update order status"
        });
    }
});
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
        console.error("Order Tracking Error:", error);

        res.status(500).json({
            message: "Unable to track order."
        });
    }
});
// PLACE CUSTOMER ORDER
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

        // Fetch products from Supabase
        const { data: products, error: productError } = await supabase
            .from("products")
            .select("*");

        if (productError) throw productError;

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
                price,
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

        if (databaseError) throw databaseError;

        console.log("Order successfully saved to Supabase!");

        res.status(201).json({
            message: "Order placed successfully!",
            order: newOrder,
            emailSent: false
        });

    } catch (error) {
        console.error("Order Error:", error);

        res.status(500).json({
            message: error.message || "Unable to place order"
        });
    }
});
app.get("/api/test", async (req, res) => {
    try {
        const { data, error } = await supabase
            .from("products")
            .select("id")
            .limit(1);

        if (error) throw error;

        res.json({
            success: true,
            message: "Cloudflare connected to Supabase!",
            productsFound: data.length
        });
    } catch (error) {
        console.error(error);
        res.status(500).json({
            success: false,
            message: "Supabase connection failed."
        });
    }
});

app.listen(3000);

export default httpServerHandler({ port: 3000 });
