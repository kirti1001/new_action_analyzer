
from flask import Flask, render_template, request, jsonify

app = Flask(__name__)

@app.route("/")
def hello_world():
    return render_template("index.html", title="Hello")

@app.route("/api/sample", methods=["POST"])  # Add this route
def handle_sample():
    try:
        data = request.get_json()
        frame = data.get('frame')
        stage = data.get('stage')
        
        print(f"Received frame data for stage: {stage}")
        # Process your data here (save to database, etc.)
        
        return jsonify({"status": "success", "message": "Data received"})
    except Exception as e:
        return jsonify({"status": "error", "message": str(e)}), 400
